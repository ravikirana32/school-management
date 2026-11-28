import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { authenticate } from "../auth/auth.middleware.js";
import { withTenantContext } from "../auth/tenant-context.js";
import { hasSchoolPermission } from "../auth/school-permissions.js";
import { hasActiveSchoolMembership } from "../schools/school-config.authorization.js";
import { getSuppressionHashKeys, type SuppressionHashKey } from "./email-suppression.js";
import { computeSuppressionHashAliases } from "./suppression-hash-alias.js";
import { parseNotificationPageOptions } from "./notification-pagination.js";
import { consumeNotificationRateLimit } from "./notification-webhook-rate-limit.js";

export const notificationSuppressionRouter = Router();
notificationSuppressionRouter.use(authenticate);
const wrap=(fn:(req:Request,res:Response)=>Promise<unknown>):RequestHandler=>(req,res,next:NextFunction)=>{void Promise.resolve(fn(req,res)).catch(next);};
const routeParam=(req:Request,name:string):string=>String(req.params[name]??"");
async function scope(req:Request,res:Response){const organizationId=String(req.params.organizationId||""),schoolId=String(req.params.schoolId||""),userId=req.auth!.userId;if(!await hasActiveSchoolMembership(userId,organizationId,schoolId)){res.status(403).json({error:"Active school membership required"});return null;}if(!await hasSchoolPermission(userId,organizationId,schoolId,"school.settings.manage")){res.status(403).json({error:"Missing required permission: school.settings.manage"});return null;}return {organizationId,schoolId,userId};}
const emailBody=z.object({email:z.string().trim().email().max(254),reason:z.enum(["BOUNCE","COMPLAINT","MANUAL","PROVIDER_POLICY"]),sourceEventId:z.string().max(200).optional()});
notificationSuppressionRouter.get("/:organizationId/:schoolId/notification-suppressions",wrap(async(req,res)=>{
  const s=await scope(req,res);if(!s)return;
  const status=typeof req.query.status==="string"&&["ACTIVE","RELEASED"].includes(req.query.status)?req.query.status:"ACTIVE";
  const pageOptions=parseNotificationPageOptions({limit:req.query.limit,cursor:req.query.cursor});
  const {limit,cursor}=pageOptions;
  if(pageOptions.invalidCursor)return res.status(400).json({error:"Invalid suppression cursor"});
  const result=await withTenantContext(prisma,s,async tx=>{
    if(cursor){const cursorRow=await tx.notificationEmailSuppression.findFirst({where:{id:cursor,organizationId:s.organizationId,schoolId:s.schoolId},select:{id:true}});if(!cursorRow)return {invalidCursor:true as const};}
    const page=await tx.notificationEmailSuppression.findMany({where:{organizationId:s.organizationId,schoolId:s.schoolId,status},orderBy:[{createdAt:"desc"},{id:"desc"}],take:limit+1,...(cursor?{cursor:{id:cursor},skip:1}:{}),select:{id:true,reason:true,status:true,sourceEventId:true,createdAt:true,releasedAt:true,releaseReason:true}});
    const hasMore=page.length>limit;const suppressions=page.slice(0,limit);
    if(!suppressions.length)return {rows:[],hasMore:false,nextCursor:null};
    const events=await tx.notificationEmailSuppressionAudit.findMany({where:{organizationId:s.organizationId,schoolId:s.schoolId,suppressionId:{in:suppressions.map(row=>row.id)}},orderBy:{createdAt:"asc"},take:Math.min(limit*3,300),select:{id:true,suppressionId:true,action:true,reason:true,createdAt:true}});
    const byId=new Map<string,typeof events>();for(const event of events){const list=byId.get(event.suppressionId)||[];list.push(event);byId.set(event.suppressionId,list);}
    const rows=suppressions.map(row=>({...row,auditEvents:byId.get(row.id)||[]}));
    return {rows,hasMore,nextCursor:hasMore?(suppressions.at(-1)?.id??null):null};
  });
  if("invalidCursor" in result)return res.status(400).json({error:"Invalid suppression cursor"});
  return res.json({data:result.rows,pagination:{limit,hasMore:result.hasMore,nextCursor:result.nextCursor}});
}));
notificationSuppressionRouter.get("/:organizationId/:schoolId/notification-suppressions/key-health",wrap(async(req,res)=>{
  const s=await scope(req,res);if(!s)return;
  const health=await withTenantContext(prisma,s,async tx=>{
    const [aliases,outboxReferences]=await Promise.all([
      tx.notificationEmailSuppressionHashAlias.groupBy({by:["hashVersion","status"],where:{organizationId:s.organizationId,schoolId:s.schoolId},_count:{_all:true}}),
      tx.notificationOutbox.groupBy({by:["recipientEmailHashVersion","status"],where:{organizationId:s.organizationId,schoolId:s.schoolId,recipientEmailHashVersion:{not:null}},_count:{_all:true}}),
    ]);
    return {aliases:aliases.map(row=>({version:row.hashVersion,status:row.status,count:row._count._all})),outboxReferences:outboxReferences.map(row=>({version:row.recipientEmailHashVersion,status:row.status,count:row._count._all}))};
  });
  return res.json({data:{currentVersion:env.NOTIFICATION_SUPPRESSION_HASH_CURRENT_VERSION,previousVersion:env.NOTIFICATION_SUPPRESSION_HASH_PREVIOUS_VERSION??null,...health}});
}));
notificationSuppressionRouter.post("/:organizationId/:schoolId/notification-suppressions",wrap(async(req,res)=>{
  const s=await scope(req,res);if(!s)return;
  let rate: Awaited<ReturnType<typeof consumeNotificationRateLimit>>;
  try{rate=await consumeNotificationRateLimit("suppression-create",`${s.organizationId}:${s.schoolId}:${s.userId}`,20,60_000);}
  catch{return res.status(503).json({error:"Notification service temporarily unavailable"});}
  if(!rate.allowed){res.setHeader("Retry-After",String(rate.retryAfterSeconds));return res.status(429).json({error:"Suppression change rate limit exceeded"});}
  const parsed=emailBody.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:"Invalid suppression request",details:parsed.error.flatten()});
  let hashKeys: SuppressionHashKey[];
  try{
    hashKeys=getSuppressionHashKeys({
      currentVersion:env.NOTIFICATION_SUPPRESSION_HASH_CURRENT_VERSION,
      ...(env.NOTIFICATION_SUPPRESSION_HASH_CURRENT_SECRET?{currentSecret:env.NOTIFICATION_SUPPRESSION_HASH_CURRENT_SECRET}:{}),
      ...(env.NOTIFICATION_SUPPRESSION_HASH_PREVIOUS_SECRET?{previousSecret:env.NOTIFICATION_SUPPRESSION_HASH_PREVIOUS_SECRET}:{}),
      ...(env.NOTIFICATION_SUPPRESSION_HASH_PREVIOUS_VERSION?{previousVersion:env.NOTIFICATION_SUPPRESSION_HASH_PREVIOUS_VERSION}:{}),
      ...(env.NOTIFICATION_SUPPRESSION_HASH_SECRET?{legacySecret:env.NOTIFICATION_SUPPRESSION_HASH_SECRET}:{})
    });
  }catch{return res.status(503).json({error:"Suppression hashing is not configured"});}
  const hashes=computeSuppressionHashAliases(parsed.data.email,hashKeys);
  const currentHash=hashes[0];
  if(!currentHash)return res.status(503).json({error:"Suppression hashing is not configured"});
  let row;
  try{
    row=await withTenantContext(prisma,s,async tx=>{
      const currentAlias=await tx.notificationEmailSuppressionHashAlias.findFirst({where:{organizationId:s.organizationId,schoolId:s.schoolId,status:"ACTIVE",OR:hashes.map(hash=>({hashVersion:hash.hashVersion,emailHash:hash.emailHash}))},select:{suppressionId:true}});
      if(currentAlias){
        const current=await tx.notificationEmailSuppression.findFirst({where:{id:currentAlias.suppressionId,organizationId:s.organizationId,schoolId:s.schoolId}});
        if(current){
          await tx.notificationEmailSuppressionHashAlias.createMany({data:hashes.map(hash=>({id:randomUUID(),organizationId:s.organizationId,schoolId:s.schoolId,suppressionId:current.id,hashVersion:hash.hashVersion,emailHash:hash.emailHash,status:"ACTIVE"})),skipDuplicates:true});
          return current;
        }
      }
      const created=await tx.notificationEmailSuppression.create({data:{
        id:randomUUID(),organizationId:s.organizationId,schoolId:s.schoolId,emailHash:currentHash.emailHash,hashVersion:currentHash.hashVersion,
        reason:parsed.data.reason,...(parsed.data.sourceEventId!==undefined?{sourceEventId:parsed.data.sourceEventId}:{}),createdBy:s.userId
      }});
      await tx.notificationEmailSuppressionHashAlias.createMany({data:hashes.map(hash=>({id:randomUUID(),organizationId:s.organizationId,schoolId:s.schoolId,suppressionId:created.id,hashVersion:hash.hashVersion,emailHash:hash.emailHash,status:"ACTIVE"}))});
      await tx.notificationEmailSuppressionAudit.create({data:{id:randomUUID(),organizationId:s.organizationId,schoolId:s.schoolId,suppressionId:created.id,actorUserId:s.userId,action:"CREATED",reason:parsed.data.reason}});
      return created;
    });
  }catch(error){
    if(typeof error==="object"&&error!==null&&"code" in error&&(error as {code?:string}).code==="P2002"){
      row=await withTenantContext(prisma,s,async tx=>{
        const alias=await tx.notificationEmailSuppressionHashAlias.findFirst({where:{organizationId:s.organizationId,schoolId:s.schoolId,status:"ACTIVE",OR:hashes.map(hash=>({hashVersion:hash.hashVersion,emailHash:hash.emailHash}))},select:{suppressionId:true}});
        return alias?tx.notificationEmailSuppression.findFirst({where:{id:alias.suppressionId,organizationId:s.organizationId,schoolId:s.schoolId}}):null;
      });
    }else throw error;
  }
  if(!row)return res.status(409).json({error:"Suppression changed concurrently; retry"});
  return res.status(201).json({data:{id:row.id,reason:row.reason,status:row.status,createdAt:row.createdAt}});
}));
notificationSuppressionRouter.post("/:organizationId/:schoolId/notification-suppressions/:suppressionId/release",wrap(async(req,res)=>{const s=await scope(req,res);if(!s)return;let rate: Awaited<ReturnType<typeof consumeNotificationRateLimit>>;try{rate=await consumeNotificationRateLimit("suppression-release",`${s.organizationId}:${s.schoolId}:${s.userId}`,20,60_000);}catch{return res.status(503).json({error:"Notification service temporarily unavailable"});}if(!rate.allowed){res.setHeader("Retry-After",String(rate.retryAfterSeconds));return res.status(429).json({error:"Suppression change rate limit exceeded"});}const parsed=z.object({reason:z.string().trim().min(8).max(500)}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"A release reason of 8–500 characters is required"});const row=await withTenantContext(prisma,s,async tx=>{const existing=await tx.notificationEmailSuppression.findFirst({where:{id:routeParam(req,"suppressionId"),organizationId:s.organizationId,schoolId:s.schoolId,status:"ACTIVE"},select:{id:true}});if(!existing)return null;const releasedAt=new Date();const updated=await tx.notificationEmailSuppression.updateMany({where:{id:existing.id,organizationId:s.organizationId,schoolId:s.schoolId,status:"ACTIVE"},data:{status:"RELEASED",releasedBy:s.userId,releasedAt,releaseReason:parsed.data.reason}});if(updated.count!==1)return null;await tx.notificationEmailSuppressionHashAlias.updateMany({where:{suppressionId:existing.id,organizationId:s.organizationId,schoolId:s.schoolId,status:"ACTIVE"},data:{status:"RELEASED",releasedAt}});await tx.notificationEmailSuppressionAudit.create({data:{id:randomUUID(),organizationId:s.organizationId,schoolId:s.schoolId,suppressionId:existing.id,actorUserId:s.userId,action:"RELEASED",reason:parsed.data.reason}});return {id:existing.id,status:"RELEASED",releasedAt};});if(!row)return res.status(404).json({error:"Active suppression not found"});return res.json({data:{id:row.id,status:row.status,releasedAt:row.releasedAt}});}));

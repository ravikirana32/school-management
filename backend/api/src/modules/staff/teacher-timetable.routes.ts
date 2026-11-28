import { Router, type Request, type Response, type NextFunction, type RequestHandler } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { withoutUndefined } from "../../lib/without-undefined.js";
import { authenticate } from "../auth/auth.middleware.js";
import { withTenantContext } from "../auth/tenant-context.js";
import { hasSchoolAdminAccess } from "../organizations/organization.authorization.js";
import { hasSchoolPermission } from "../auth/school-permissions.js";
import { hasActiveSchoolMembership } from "../schools/school-config.authorization.js";

import { parseTimetableCsv, serializeTimetableCsv } from "./timetable-csv.js";
import { buildLegacyRoomUsageReport } from "./room-lifecycle.js";

export const teacherTimetableRouter = Router();
teacherTimetableRouter.use(authenticate);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(`${v}T00:00:00.000Z`);return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===v;});
type SchoolScope = { organizationId: string; schoolId: string; userId: string };
type SlotConflictInput = {
 teacherAssignmentId: string;
 academicYearId: string;
 dayOfWeek: number;
 startsAt: string;
 endsAt: string;
 room?: string | null | undefined;
 effectiveFrom?: string | null | undefined;
 effectiveTo?: string | null | undefined;
};
const asyncRoute = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
 (req, res, next: NextFunction) => { void Promise.resolve(fn(req, res)).catch(next); };
const slotSchema = z.object({teacherAssignmentId:z.string().min(1),academicYearId:z.string().min(1),dayOfWeek:z.number().int().min(1).max(7),periodNumber:z.number().int().min(1).max(20),startsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),subjectName:z.string().trim().min(1).max(100),room:z.string().trim().max(50).optional(),effectiveFrom:dateSchema.optional(),effectiveTo:dateSchema.optional()}).refine(v=>v.startsAt<v.endsAt,{message:"End time must be after start time",path:["endsAt"]}).refine(v=>!v.effectiveFrom||!v.effectiveTo||v.effectiveFrom<=v.effectiveTo,{message:"Effective date range is invalid",path:["effectiveTo"]});
type SlotInput = z.infer<typeof slotSchema>;
type StagedSlot = Omit<SlotInput, "room" | "effectiveFrom" | "effectiveTo"> & {
 staffMemberId?: string;
 room?: string | null | undefined;
 effectiveFrom?: string | null | undefined;
 effectiveTo?: string | null | undefined;
};
function withoutStaffMemberId<T extends { staffMemberId?: string }>(slot: T): Omit<T, "staffMemberId"> {
 const { staffMemberId, ...input } = slot;
 void staffMemberId;
 return input;
}
function routeParam(req:Request,name:string):string{return String(req.params[name]??"");}
function hasErrorCode(error:unknown,code:string):boolean{return typeof error==="object"&&error!==null&&"code" in error&&error.code===code;}
async function canonicalRoomCode(tx:Prisma.TransactionClient, ctx:SchoolScope, value?:string|null):Promise<string|null|undefined> {
 if(value===undefined)return undefined; if(value===null||!value.trim())return null;
 const code=value.trim().toUpperCase();
 const room=await tx.schoolRoom.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,code,isActive:true},select:{code:true}});
 return room?.code ?? "__INVALID_ROOM_CODE__";
}
async function scope(req:Request,res:Response){const organizationId=String(req.params.organizationId||""),schoolId=String(req.params.schoolId||""),userId=req.auth!.userId;if(!await hasActiveSchoolMembership(userId,organizationId,schoolId)){res.status(403).json({error:"Active school membership required"});return null;}return {organizationId,schoolId,userId};}
async function canManageTimetable(userId:string,organizationId:string,schoolId:string){
 return await hasSchoolAdminAccess(userId,organizationId,schoolId) || await hasSchoolPermission(userId,organizationId,schoolId,"academics.manage");
}

// Teacher's own daily timetable. The date is school-local calendar date supplied by the client.
teacherTimetableRouter.get("/:organizationId/:schoolId/teacher/me/timetable",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;
 const parsed=dateSchema.safeParse(req.query.date);if(!parsed.success)return res.status(400).json({error:"A valid date=YYYY-MM-DD is required"});
 const date=new Date(`${parsed.data}T00:00:00.000Z`);const dayOfWeek=((date.getUTCDay()+6)%7)+1;const next=new Date(date);next.setUTCDate(next.getUTCDate()+1);
 const data=await withTenantContext(prisma,ctx,async tx=>{
  const staff=await tx.staffMember.findFirst({where:{userId:ctx.userId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,status:"ACTIVE"},select:{id:true}});
  if(!staff)return null;
  const assignments=await tx.teacherAssignment.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,staffMemberId:staff.id,isActive:true,OR:[{startsOn:null},{startsOn:{lte:date}}],AND:[{OR:[{endsOn:null},{endsOn:{gte:date}}]}]},select:{id:true,academicYearId:true,gradeLevelId:true,sectionName:true}});
  const assignmentIds=assignments.map(a=>a.id);
  const [slots,events,attendanceSessions]=await Promise.all([
   tx.teacherTimetableSlot.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,teacherAssignmentId:{in:assignmentIds},academicYearId:{in:assignments.map(a=>a.academicYearId)},dayOfWeek,isActive:true,OR:[{effectiveFrom:null},{effectiveFrom:{lte:date}}],AND:[{OR:[{effectiveTo:null},{effectiveTo:{gte:date}}]}]},orderBy:[{startsAt:"asc"},{periodNumber:"asc"}]}),
   tx.calendarEvent.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,startsAt:{lt:next},endsAt:{gte:date},audience:{in:["ALL","STAFF"]}},select:{id:true,title:true,eventType:true,startsAt:true,endsAt:true,isAllDay:true,isInstructionDay:true,location:true},orderBy:{startsAt:"asc"},take:50}),
   tx.attendanceSession.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,sessionDate:date,OR:assignments.map(a=>({academicYearId:a.academicYearId,gradeLevelId:a.gradeLevelId,sectionName:a.sectionName}))},select:{id:true,academicYearId:true,gradeLevelId:true,sectionName:true,status:true},orderBy:{createdAt:"asc"},take:100})
  ]);
  const assignmentById=new Map(assignments.map(a=>[a.id,a]));
  const substituteExceptions=assignmentIds.length?await tx.teacherTimetableException.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,exceptionDate:date,isActive:true,exceptionType:"SUBSTITUTE",substituteAssignmentId:{in:assignmentIds}}}):[];
  const extraSlotIds=substituteExceptions.map(item=>item.timetableSlotId).filter(id=>!slots.some(slot=>slot.id===id));
  const extraSlots=extraSlotIds.length?await tx.teacherTimetableSlot.findMany({where:{id:{in:extraSlotIds},organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true}}):[];
  const allSlots=[...slots,...extraSlots];
  const exceptions=await tx.teacherTimetableException.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,exceptionDate:date,isActive:true,timetableSlotId:{in:allSlots.map(slot=>slot.id)}}});
  const exceptionBySlot=new Map(exceptions.map(item=>[item.timetableSlotId,item]));
  const substituteIds=exceptions.flatMap(item=>item.substituteAssignmentId?[item.substituteAssignmentId]:[]);
  const substituteAssignments=substituteIds.length?await tx.teacherAssignment.findMany({where:{id:{in:substituteIds},organizationId:ctx.organizationId,schoolId:ctx.schoolId},select:{id:true,staffMemberId:true,gradeLevelId:true,sectionName:true}}):[];
  const substituteById=new Map(substituteAssignments.map(a=>[a.id,a]));
  const visibleSlots=allSlots.filter(slot=>{const exception=exceptionBySlot.get(slot.id);if(exception?.exceptionType==="SUBSTITUTE")return !!exception.substituteAssignmentId&&assignmentIds.includes(exception.substituteAssignmentId);return assignmentIds.includes(slot.teacherAssignmentId);}).map(slot=>{const exception=exceptionBySlot.get(slot.id)||null;const isSubstitute=!!exception?.substituteAssignmentId&&assignmentIds.includes(exception.substituteAssignmentId);return {...slot,assignment:isSubstitute?assignmentById.get(exception!.substituteAssignmentId!)||null:assignmentById.get(slot.teacherAssignmentId)||null,exception,isSubstitute,substituteAssignment:exception?.substituteAssignmentId?substituteById.get(exception.substituteAssignmentId)||null:null,cancelled:exception?.exceptionType==="CANCEL",displayStartsAt:exception?.startsAt||slot.startsAt,displayEndsAt:exception?.endsAt||slot.endsAt,displayRoom:exception?.room||slot.room};});
  const schoolClosed=events.some(event=>(event.eventType==="HOLIDAY"||event.eventType==="CLOSURE")&&!event.isInstructionDay);
  return {date:parsed.data,dayOfWeek,schoolClosed,slots:schoolClosed?[]:visibleSlots.filter(slot=>!slot.cancelled),cancelledSlots:visibleSlots.filter(slot=>slot.cancelled),events,attendanceSessions};
 });
 if(!data)return res.status(403).json({error:"Active linked teacher profile required"});
 return res.json({data});
}));

// School administrator timetable setup; slots can only be attached to assignments in this school.
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/slots",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const slots=await withTenantContext(prisma,ctx,tx=>tx.teacherTimetableSlot.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true,...(req.query.academicYearId?{academicYearId:String(req.query.academicYearId)}:{})},orderBy:[{dayOfWeek:"asc"},{startsAt:"asc"}],take:1000}));return res.json({data:slots});
}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/slots",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const parsed=slotSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid timetable slot",details:parsed.error.flatten()});
 const input=parsed.data;
 const result=await withTenantContext(prisma,ctx,async tx=>{
  await acquireTimetableWriteLock(tx,ctx,input.academicYearId);
  const canonicalRoom=await canonicalRoomCode(tx,ctx,input.room); if(canonicalRoom==="__INVALID_ROOM_CODE__")return {invalidRoom:true};
  const assignment=await tx.teacherAssignment.findFirst({where:{id:input.teacherAssignmentId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:input.academicYearId,isActive:true},select:{id:true,staffMemberId:true}});if(!assignment)return null;
  const teacherAssignments=await tx.teacherAssignment.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,staffMemberId:assignment.staffMemberId,academicYearId:input.academicYearId,isActive:true},select:{id:true}});
  const collisionScopes:Prisma.TeacherTimetableSlotWhereInput[]=[{teacherAssignmentId:{in:teacherAssignments.map(a=>a.id)}}];if(canonicalRoom)collisionScopes.push({room:canonicalRoom});
  const overlaps=await tx.teacherTimetableSlot.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:input.academicYearId,dayOfWeek:input.dayOfWeek,isActive:true,startsAt:{lt:input.endsAt},endsAt:{gt:input.startsAt},AND:[{OR:[{effectiveTo:null},{effectiveTo:{gte:input.effectiveFrom?new Date(input.effectiveFrom):new Date("0001-01-01")}}]},{OR:[{effectiveFrom:null},{effectiveFrom:{lte:input.effectiveTo?new Date(input.effectiveTo):new Date("9999-12-31")}}]},{OR:collisionScopes}]},select:{id:true}});if(overlaps)return {conflict:true};
  return tx.teacherTimetableSlot.create({data:withoutUndefined({...input,room:canonicalRoom,organizationId:ctx.organizationId,schoolId:ctx.schoolId,createdBy:ctx.userId,effectiveFrom:input.effectiveFrom?new Date(input.effectiveFrom):undefined,effectiveTo:input.effectiveTo?new Date(input.effectiveTo):undefined})});
 });
 if(!result)return res.status(400).json({error:"Active teacher assignment not found in this school and academic year"});if("invalidRoom" in result)return res.status(400).json({error:"Room must be an active canonical room code from this school"});if("conflict" in result)return res.status(409).json({error:"The teacher or room already has an overlapping slot for this weekday and effective date range"});return res.status(201).json({data:result});
}));


// P19 shared validation helpers. All writes remain inside tenant context.
function dateRangesOverlap(aFrom?: string | null, aTo?: string | null, bFrom?: string | null, bTo?: string | null) {
 const min="0001-01-01", max="9999-12-31";
 return (aFrom||min) <= (bTo||max) && (bFrom||min) <= (aTo||max);
}
function clockRangesOverlap(aStart:string,aEnd:string,bStart:string,bEnd:string) {
 return aStart < bEnd && aEnd > bStart;
}
async function acquireTimetableWriteLock(tx:Prisma.TransactionClient, ctx:SchoolScope, academicYearId:string) {
 // School-wide lock coordinates room lifecycle with all timetable writers; the
 // second lock preserves the existing academic-year serialization boundary.
 await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", `${ctx.organizationId}:${ctx.schoolId}`);
 await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", `${ctx.organizationId}:${ctx.schoolId}:${academicYearId}`);
}
async function findSlotConflict(tx:Prisma.TransactionClient, ctx:SchoolScope, input:SlotConflictInput, excludeId?:string) {
 const assignment=await tx.teacherAssignment.findFirst({where:{id:input.teacherAssignmentId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:input.academicYearId,isActive:true},select:{id:true,staffMemberId:true}});
 if(!assignment)return {kind:"ASSIGNMENT" as const};
 const peerAssignments=await tx.teacherAssignment.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:input.academicYearId,staffMemberId:assignment.staffMemberId,isActive:true},select:{id:true}});
 const peerIds=peerAssignments.map(a=>a.id);
 const peers=await tx.teacherTimetableSlot.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:input.academicYearId,dayOfWeek:input.dayOfWeek,isActive:true,...(excludeId?{id:{not:excludeId}}:{})},select:{id:true,teacherAssignmentId:true,startsAt:true,endsAt:true,room:true,effectiveFrom:true,effectiveTo:true}});
 for(const existing of peers){
  const sameTeacher=peerIds.includes(existing.teacherAssignmentId);
  const sameRoom=!!input.room && !!existing.room && input.room.trim().toLocaleLowerCase()===existing.room.trim().toLocaleLowerCase();
  if((sameTeacher||sameRoom) && clockRangesOverlap(input.startsAt,input.endsAt,existing.startsAt,existing.endsAt) && dateRangesOverlap(input.effectiveFrom,input.effectiveTo,existing.effectiveFrom?.toISOString().slice(0,10),existing.effectiveTo?.toISOString().slice(0,10)))
   return {kind:sameTeacher?"TEACHER":"ROOM" as const, conflictingSlotId:existing.id};
 }
 return null;
}
const updateSlotSchema=z.object({teacherAssignmentId:z.string().min(1),academicYearId:z.string().min(1),dayOfWeek:z.number().int().min(1).max(7),periodNumber:z.number().int().min(1).max(20),startsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),subjectName:z.string().trim().min(1).max(100),room:z.string().trim().max(50).nullable(),effectiveFrom:dateSchema.nullable(),effectiveTo:dateSchema.nullable()}).partial().refine(v=>Object.keys(v).length>0,{message:"At least one field is required"});
const bulkSchema=z.object({slots:z.array(slotSchema).min(1).max(500),mode:z.enum(["VALIDATE","IMPORT"]).default("VALIDATE")});

// P19: update a slot after revalidating the complete merged record.
teacherTimetableRouter.patch("/:organizationId/:schoolId/timetable/slots/:slotId",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const parsed=updateSlotSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid timetable update",details:parsed.error.flatten()});
 const result=await withTenantContext(prisma,ctx,async tx=>{
  const current=await tx.teacherTimetableSlot.findFirst({where:{id:routeParam(req,"slotId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true}});if(!current)return {kind:"NOT_FOUND" as const};
  const merged={teacherAssignmentId:parsed.data.teacherAssignmentId??current.teacherAssignmentId,academicYearId:parsed.data.academicYearId??current.academicYearId,dayOfWeek:parsed.data.dayOfWeek??current.dayOfWeek,periodNumber:parsed.data.periodNumber??current.periodNumber,startsAt:parsed.data.startsAt??current.startsAt,endsAt:parsed.data.endsAt??current.endsAt,subjectName:parsed.data.subjectName??current.subjectName,room:Object.prototype.hasOwnProperty.call(parsed.data,"room")?parsed.data.room:current.room,effectiveFrom:Object.prototype.hasOwnProperty.call(parsed.data,"effectiveFrom")?(parsed.data.effectiveFrom||undefined):current.effectiveFrom?.toISOString().slice(0,10),effectiveTo:Object.prototype.hasOwnProperty.call(parsed.data,"effectiveTo")?(parsed.data.effectiveTo||undefined):current.effectiveTo?.toISOString().slice(0,10)};
  await acquireTimetableWriteLock(tx,ctx,merged.academicYearId);
  if(Object.prototype.hasOwnProperty.call(parsed.data,"room")){const canonical=await canonicalRoomCode(tx,ctx,parsed.data.room);if(canonical==="__INVALID_ROOM_CODE__")return {kind:"INVALID_ROOM" as const};merged.room=canonical;}
  if(merged.startsAt>=merged.endsAt || (merged.effectiveFrom&&merged.effectiveTo&&merged.effectiveFrom>merged.effectiveTo))return {kind:"INVALID_RANGE" as const};
  const conflict=await findSlotConflict(tx,ctx,merged, current.id);if(conflict)return {kind:"CONFLICT" as const,conflict};
  return {kind:"UPDATED" as const,data:await tx.teacherTimetableSlot.update({where:{id:current.id},data:withoutUndefined({...parsed.data,...(Object.prototype.hasOwnProperty.call(parsed.data,"effectiveFrom")?{effectiveFrom:parsed.data.effectiveFrom?new Date(parsed.data.effectiveFrom):null}:{}),...(Object.prototype.hasOwnProperty.call(parsed.data,"effectiveTo")?{effectiveTo:parsed.data.effectiveTo?new Date(parsed.data.effectiveTo):null}:{})})})};
 });
 if(result.kind==="NOT_FOUND")return res.status(404).json({error:"Timetable slot not found"});if(result.kind==="INVALID_RANGE")return res.status(400).json({error:"Invalid time or effective date range"});if(result.kind==="INVALID_ROOM")return res.status(400).json({error:"Room must be an active canonical room code from this school"});if(result.kind==="CONFLICT")return res.status(409).json({error:"Teacher or room timetable conflict",details:result.conflict});return res.json({data:result.data});
}));

// P19: validate or import a batch. Validation is all-or-nothing; no partial inserts.
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/slots/bulk",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const parsed=bulkSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid timetable batch",details:parsed.error.flatten()});
 const result=await withTenantContext(prisma,ctx,async tx=>{
  const yearIds=[...new Set(parsed.data.slots.map(item=>item.academicYearId))].sort();for(const yearId of yearIds)await acquireTimetableWriteLock(tx,ctx,yearId);
  const conflicts:Array<{row:number;kind:string;conflictsWith?:number;conflictingSlotId?:string}>=[];const staged:StagedSlot[]=[];
  for(const [index,item] of parsed.data.slots.entries()){
   const i=index;
   const canonicalRoom=await canonicalRoomCode(tx,ctx,item.room);if(canonicalRoom==="__INVALID_ROOM_CODE__"){conflicts.push({row:i+1,kind:"INVALID_ROOM_CODE"});staged.push(item);continue;}item.room=canonicalRoom||undefined;
   const assignment=await tx.teacherAssignment.findFirst({where:{id:item.teacherAssignmentId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:item.academicYearId,isActive:true},select:{id:true,staffMemberId:true}});
   if(!assignment){conflicts.push({row:i+1,kind:"INVALID_ASSIGNMENT"});staged.push(item);continue;}
   const duplicate=staged.find(prior=>prior.dayOfWeek===item.dayOfWeek&&prior.academicYearId===item.academicYearId&&clockRangesOverlap(item.startsAt,item.endsAt,prior.startsAt,prior.endsAt)&&dateRangesOverlap(item.effectiveFrom,item.effectiveTo,prior.effectiveFrom,prior.effectiveTo)&&(prior.staffMemberId===assignment.staffMemberId || (!!item.room&&!!prior.room&&item.room===prior.room)));
   const conflict=await findSlotConflict(tx,ctx,item);
   if(duplicate)conflicts.push({row:i+1,kind:"BATCH_DUPLICATE",conflictsWith:staged.indexOf(duplicate)+1});
   if(conflict)conflicts.push({row:i+1,...conflict});
   staged.push({...item,staffMemberId:assignment.staffMemberId});
  }
  if(conflicts.length || parsed.data.mode==="VALIDATE")return {valid:conflicts.length===0,conflicts,created:0};
  const created=await tx.teacherTimetableSlot.createMany({data:staged.map(item=>withoutUndefined({...withoutStaffMemberId(item),organizationId:ctx.organizationId,schoolId:ctx.schoolId,createdBy:ctx.userId,room:item.room??null,effectiveFrom:item.effectiveFrom?new Date(item.effectiveFrom):null,effectiveTo:item.effectiveTo?new Date(item.effectiveTo):null}))});
  return {valid:true,conflicts:[],created:created.count};
 });
 if(!result.valid)return res.status(409).json({data:result});return res.status(parsed.data.mode==="IMPORT"?201:200).json({data:result});
}));

// P19: machine-readable export; consumers can save as CSV/JSON without leaking other tenants.
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/slots/export",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const rows=await withTenantContext(prisma,ctx,tx=>tx.teacherTimetableSlot.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true,...(req.query.academicYearId?{academicYearId:String(req.query.academicYearId)}:{})},orderBy:[{dayOfWeek:"asc"},{startsAt:"asc"}],take:5000}));
 return res.json({data:rows,meta:{count:rows.length,format:"json",truncated:rows.length===5000}});
}));

teacherTimetableRouter.delete("/:organizationId/:schoolId/timetable/slots/:slotId",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const result=await withTenantContext(prisma,ctx,tx=>tx.teacherTimetableSlot.updateMany({where:{id:routeParam(req,"slotId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true},data:withoutUndefined({isActive:false})}));if(!result.count)return res.status(404).json({error:"Timetable slot not found"});return res.json({data:{deactivated:true}});
}));


// P20 canonical room inventory.
const roomSchema=z.object({code:z.string().trim().min(1).max(30).regex(/^[A-Za-z0-9_-]+$/),name:z.string().trim().min(1).max(100),roomType:z.string().trim().max(50).optional(),capacity:z.number().int().positive().max(5000).optional(),floor:z.string().trim().max(30).optional()});
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/rooms",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const rooms=await withTenantContext(prisma,ctx,tx=>tx.schoolRoom.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,...(req.query.includeInactive==="true"?{}:{isActive:true})},orderBy:{code:"asc"},take:500}));return res.json({data:rooms});
}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/rooms",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const parsed=roomSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid room",details:parsed.error.flatten()});
 const room=await withTenantContext(prisma,ctx,tx=>tx.schoolRoom.create({data:withoutUndefined({...parsed.data,code:parsed.data.code.toUpperCase(),organizationId:ctx.organizationId,schoolId:ctx.schoolId,createdBy:ctx.userId})}).catch(error=>{if(hasErrorCode(error,"P2002"))return null;throw error;}));if(!room)return res.status(409).json({error:"Room code already exists in this school"});return res.status(201).json({data:room});
}));
// P22 room lifecycle: codes are immutable once created because timetable slots
// currently retain the canonical code as a scalar. Metadata and activation are editable.
const roomPatchSchema=z.object({name:z.string().trim().min(1).max(100).optional(),roomType:z.string().trim().max(50).nullable().optional(),capacity:z.number().int().positive().max(5000).nullable().optional(),floor:z.string().trim().max(30).nullable().optional(),isActive:z.boolean().optional()}).refine(v=>Object.keys(v).length>0,{message:"At least one room field is required"});
// P22: non-destructive inventory of historical free-text room labels. No rows are rewritten.
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/rooms/legacy-usage",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const data=await withTenantContext(prisma,ctx,async tx=>{const [slots,exceptions,rooms]=await Promise.all([tx.teacherTimetableSlot.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,room:{not:null}},select:{room:true,isActive:true}}),tx.teacherTimetableException.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,room:{not:null}},select:{room:true,isActive:true}}),tx.schoolRoom.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId},select:{code:true,isActive:true}})]);return buildLegacyRoomUsageReport(slots,exceptions,rooms);});return res.json({data,meta:{destructive:false,scope:"school"}});
}));

// P23 reviewed alias registry: mappings start pending and require explicit approval.
const roomAliasSchema=z.object({aliasLabel:z.string().trim().min(1).max(100),canonicalRoomCode:z.string().trim().min(1).max(30).regex(/^[A-Za-z0-9_-]+$/)});
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/rooms/aliases",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const rows=await withTenantContext(prisma,ctx,tx=>tx.schoolRoomAlias.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId},orderBy:{aliasLabel:"asc"},take:1000}));return res.json({data:rows});
}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/rooms/aliases",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const parsed=roomAliasSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid room alias",details:parsed.error.flatten()});
 const aliasLabel=parsed.data.aliasLabel.trim(),normalizedLabel=aliasLabel.toLocaleLowerCase("en-US"),canonicalRoomCode=parsed.data.canonicalRoomCode.toUpperCase();
 const result=await withTenantContext(prisma,ctx,async tx=>{const room=await tx.schoolRoom.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,code:canonicalRoomCode,isActive:true},select:{code:true}});if(!room)return {kind:"INVALID_ROOM" as const};const existing=await tx.schoolRoomAlias.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,normalizedLabel}});if(existing)return {kind:"EXISTS" as const};const row=await tx.schoolRoomAlias.create({data:withoutUndefined({organizationId:ctx.organizationId,schoolId:ctx.schoolId,aliasLabel,normalizedLabel,canonicalRoomCode,status:"PENDING",createdBy:ctx.userId})});await tx.auditLog.create({data:withoutUndefined({actorUserId:ctx.userId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,action:"timetable.room_alias.created",resourceType:"SchoolRoomAlias",resourceId:row.id,outcome:"SUCCESS",metadata:{normalizedLabel,canonicalRoomCode,status:"PENDING"}})});return {kind:"CREATED" as const,row};});
 if(result.kind==="INVALID_ROOM")return res.status(400).json({error:"Canonical room must be active in this school"});if(result.kind==="EXISTS")return res.status(409).json({error:"An alias with this normalized label already exists"});return res.status(201).json({data:result.row});
}));
// P24 non-mutating dry run: reports exact impact and validates the canonical target.
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/rooms/aliases/:aliasId/preview",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const data=await withTenantContext(prisma,ctx,async tx=>{
  const alias=await tx.schoolRoomAlias.findFirst({where:{id:routeParam(req,"aliasId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId}});if(!alias)return null;
  const room=await tx.schoolRoom.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,code:alias.canonicalRoomCode},select:{code:true,name:true,isActive:true}});
  const counts=await tx.$queryRaw<Array<{slots:bigint;exceptions:bigint;activeSlots:bigint;activeExceptions:bigint}>>`SELECT
   (SELECT count(*) FROM "TeacherTimetableSlot" WHERE "organizationId"=${ctx.organizationId} AND "schoolId"=${ctx.schoolId} AND lower(btrim("room"))=${alias.normalizedLabel}) AS slots,
   (SELECT count(*) FROM "TeacherTimetableException" WHERE "organizationId"=${ctx.organizationId} AND "schoolId"=${ctx.schoolId} AND lower(btrim("room"))=${alias.normalizedLabel}) AS exceptions,
   (SELECT count(*) FROM "TeacherTimetableSlot" WHERE "organizationId"=${ctx.organizationId} AND "schoolId"=${ctx.schoolId} AND "isActive"=true AND lower(btrim("room"))=${alias.normalizedLabel}) AS "activeSlots",
   (SELECT count(*) FROM "TeacherTimetableException" WHERE "organizationId"=${ctx.organizationId} AND "schoolId"=${ctx.schoolId} AND "isActive"=true AND lower(btrim("room"))=${alias.normalizedLabel}) AS "activeExceptions"`;
  const impact=counts[0];
  return {alias:{id:alias.id,label:alias.aliasLabel,status:alias.status,canonicalRoomCode:alias.canonicalRoomCode},targetRoom:room,validTarget:!!room?.isActive,totalMatchingSlots:Number(impact?.slots??0),totalMatchingExceptions:Number(impact?.exceptions??0),activeMatchingSlots:Number(impact?.activeSlots??0),activeMatchingExceptions:Number(impact?.activeExceptions??0),canApply:alias.status==="APPROVED"&&!!room?.isActive,destructive:false};
 });
 if(!data)return res.status(404).json({error:"Room alias not found"});return res.json({data});
}));

teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/rooms/aliases/:aliasId/approve",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const result=await withTenantContext(prisma,ctx,async tx=>{const row=await tx.schoolRoomAlias.findFirst({where:{id:routeParam(req,"aliasId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId}});if(!row)return {kind:"NOT_FOUND" as const};if(row.status==="APPLIED")return {kind:"APPLIED" as const};if(row.createdBy===ctx.userId)return {kind:"MAKER_CANNOT_APPROVE" as const};const room=await tx.schoolRoom.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,code:row.canonicalRoomCode,isActive:true}});if(!room)return {kind:"INVALID_ROOM" as const};const approved=await tx.schoolRoomAlias.update({where:{id:row.id},data:withoutUndefined({status:"APPROVED",approvedBy:ctx.userId})});await tx.auditLog.create({data:withoutUndefined({actorUserId:ctx.userId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,action:"timetable.room_alias.approved",resourceType:"SchoolRoomAlias",resourceId:row.id,outcome:"SUCCESS",metadata:{createdBy:row.createdBy,approvedBy:ctx.userId,canonicalRoomCode:row.canonicalRoomCode}})});return {kind:"APPROVED" as const,row:approved};});
 if(result.kind==="NOT_FOUND")return res.status(404).json({error:"Room alias not found"});if(result.kind==="MAKER_CANNOT_APPROVE")return res.status(403).json({error:"A different school administrator must approve this alias"});if(result.kind==="INVALID_ROOM")return res.status(409).json({error:"Mapped canonical room is no longer active"});return res.json({data:result.kind==="APPLIED"?{status:"APPLIED"}:result.row});
}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/rooms/aliases/:aliasId/apply",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const result=await withTenantContext(prisma,ctx,async tx=>{await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",`${ctx.organizationId}:${ctx.schoolId}`);const alias=await tx.schoolRoomAlias.findFirst({where:{id:routeParam(req,"aliasId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId}});if(!alias)return {kind:"NOT_FOUND" as const};if(alias.status!=="APPROVED")return {kind:"NOT_APPROVED" as const};const room=await tx.schoolRoom.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,code:alias.canonicalRoomCode,isActive:true}});if(!room)return {kind:"INVALID_ROOM" as const};const updatedSlots=await tx.$executeRawUnsafe('UPDATE "TeacherTimetableSlot" SET "room" = $1 WHERE "organizationId" = $2 AND "schoolId" = $3 AND lower(btrim("room")) = $4',alias.canonicalRoomCode,ctx.organizationId,ctx.schoolId,alias.normalizedLabel);const updatedExceptions=await tx.$executeRawUnsafe('UPDATE "TeacherTimetableException" SET "room" = $1 WHERE "organizationId" = $2 AND "schoolId" = $3 AND lower(btrim("room")) = $4',alias.canonicalRoomCode,ctx.organizationId,ctx.schoolId,alias.normalizedLabel);const updated=await tx.schoolRoomAlias.update({where:{id:alias.id},data:withoutUndefined({status:"APPLIED",appliedAt:new Date()})});await tx.auditLog.create({data:withoutUndefined({actorUserId:ctx.userId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,action:"timetable.room_alias.applied",resourceType:"SchoolRoomAlias",resourceId:alias.id,outcome:"SUCCESS",metadata:{updatedSlots:Number(updatedSlots),updatedExceptions:Number(updatedExceptions),canonicalRoomCode:alias.canonicalRoomCode}})});return {kind:"APPLIED" as const,alias:updated,updatedSlots,updatedExceptions};});
 if(result.kind==="NOT_FOUND")return res.status(404).json({error:"Room alias not found"});if(result.kind==="NOT_APPROVED")return res.status(409).json({error:"Alias must be approved before migration"});if(result.kind==="INVALID_ROOM")return res.status(409).json({error:"Canonical room is no longer active"});return res.json({data:result});
}));

teacherTimetableRouter.patch("/:organizationId/:schoolId/timetable/rooms/:roomId",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const parsed=roomPatchSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid room update",details:parsed.error.flatten()});
 const result=await withTenantContext(prisma,ctx,async tx=>{await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",`${ctx.organizationId}:${ctx.schoolId}`);const room=await tx.schoolRoom.findFirst({where:{id:routeParam(req,"roomId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId}});if(!room)return {kind:"NOT_FOUND" as const};if(parsed.data.isActive===false){const [slot,exception]=await Promise.all([tx.teacherTimetableSlot.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,room:room.code,isActive:true},select:{id:true}}),tx.teacherTimetableException.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,room:room.code,isActive:true},select:{id:true}})]);if(slot||exception)return {kind:"IN_USE" as const};} const updated=await tx.schoolRoom.update({where:{id:room.id},data:withoutUndefined(parsed.data)});return {kind:"UPDATED" as const,room:updated};});
 if(result.kind==="NOT_FOUND")return res.status(404).json({error:"Room not found"});if(result.kind==="IN_USE")return res.status(409).json({error:"Room is referenced by active timetable slots or exceptions; move those assignments before deactivation"});return res.json({data:result.room});
}));
teacherTimetableRouter.delete("/:organizationId/:schoolId/timetable/rooms/:roomId",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const result=await withTenantContext(prisma,ctx,async tx=>{await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",`${ctx.organizationId}:${ctx.schoolId}`);const room=await tx.schoolRoom.findFirst({where:{id:routeParam(req,"roomId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true},select:{id:true,code:true}});if(!room)return {kind:"NOT_FOUND" as const};const [slot,exception]=await Promise.all([tx.teacherTimetableSlot.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,room:room.code,isActive:true},select:{id:true}}),tx.teacherTimetableException.findFirst({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,room:room.code,isActive:true},select:{id:true}})]);if(slot||exception)return {kind:"IN_USE" as const};await tx.schoolRoom.update({where:{id:room.id},data:withoutUndefined({isActive:false})});return {kind:"DEACTIVATED" as const};});if(result.kind==="NOT_FOUND")return res.status(404).json({error:"Room not found"});if(result.kind==="IN_USE")return res.status(409).json({error:"Room is referenced by active timetable slots or exceptions; move those assignments before deactivation"});return res.json({data:{deactivated:true}});
}));

const exceptionSchema=z.object({timetableSlotId:z.string().min(1),exceptionDate:dateSchema,exceptionType:z.enum(["CANCEL","SUBSTITUTE","OVERRIDE"]),substituteAssignmentId:z.string().min(1).optional(),startsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),endsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),room:z.string().trim().max(50).optional(),reason:z.string().trim().min(3).max(500)}).refine(v=>v.exceptionType!=="SUBSTITUTE"||!!v.substituteAssignmentId,{message:"A substitute teacher assignment is required",path:["substituteAssignmentId"]}).refine(v=>v.exceptionType!=="OVERRIDE"|| (!!v.startsAt===!!v.endsAt),{message:"Override start and end times must be supplied together"}).refine(v=>!v.startsAt||!v.endsAt||v.startsAt<v.endsAt,{message:"End time must be after start time",path:["endsAt"]});
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/exceptions",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const parsed=dateSchema.safeParse(req.query.date);if(!parsed.success)return res.status(400).json({error:"A valid date=YYYY-MM-DD is required"});const date=new Date(`${parsed.data}T00:00:00.000Z`);
 const rows=await withTenantContext(prisma,ctx,tx=>tx.teacherTimetableException.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,exceptionDate:date,isActive:true},orderBy:{createdAt:"asc"}}));return res.json({data:rows});
}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/exceptions",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});const parsed=exceptionSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid timetable exception",details:parsed.error.flatten()});const input=parsed.data;const date=new Date(`${input.exceptionDate}T00:00:00.000Z`);
 const result=await withTenantContext(prisma,ctx,async tx=>{const canonicalRoom=await canonicalRoomCode(tx,ctx,input.room);if(canonicalRoom==="__INVALID_ROOM_CODE__")return {kind:"INVALID_ROOM" as const};const slot=await tx.teacherTimetableSlot.findFirst({where:{id:input.timetableSlotId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true}});if(!slot)return {kind:"NOT_FOUND" as const};await acquireTimetableWriteLock(tx,ctx,slot.academicYearId);if(input.exceptionType==="SUBSTITUTE"){const substitute=await tx.teacherAssignment.findFirst({where:{id:input.substituteAssignmentId??"",organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:slot.academicYearId,isActive:true},select:{id:true}});if(!substitute)return {kind:"INVALID_SUBSTITUTE" as const};}if(input.exceptionType==="SUBSTITUTE"||input.exceptionType==="OVERRIDE"){const weekday=((date.getUTCDay()+6)%7)+1;const conflict=await findSlotConflict(tx,ctx,{teacherAssignmentId:input.exceptionType==="SUBSTITUTE"?(input.substituteAssignmentId??""):slot.teacherAssignmentId,academicYearId:slot.academicYearId,dayOfWeek:weekday,startsAt:input.startsAt||slot.startsAt,endsAt:input.endsAt||slot.endsAt,effectiveFrom:input.exceptionDate,effectiveTo:input.exceptionDate,room:canonicalRoom||slot.room},slot.id);if(conflict)return {kind:"CONFLICT" as const,conflict};}
 const existing=await tx.teacherTimetableException.findFirst({where:{timetableSlotId:slot.id,exceptionDate:date,organizationId:ctx.organizationId,schoolId:ctx.schoolId}});const data={exceptionType:input.exceptionType,substituteAssignmentId:input.substituteAssignmentId||null,startsAt:input.startsAt||null,endsAt:input.endsAt||null,room:canonicalRoom||null,reason:input.reason,isActive:true};if(existing)return {kind:"UPDATED" as const,data:await tx.teacherTimetableException.update({where:{id:existing.id},data})};return {kind:"CREATED" as const,data:await tx.teacherTimetableException.create({data:withoutUndefined({...data,organizationId:ctx.organizationId,schoolId:ctx.schoolId,timetableSlotId:slot.id,exceptionDate:date,createdBy:ctx.userId})})};});
 if(result.kind==="NOT_FOUND")return res.status(404).json({error:"Active timetable slot not found"});if(result.kind==="INVALID_ROOM")return res.status(400).json({error:"Room must be an active canonical room code from this school"});if(result.kind==="INVALID_SUBSTITUTE")return res.status(400).json({error:"Substitute assignment must be active in the same school and academic year"});if(result.kind==="CONFLICT")return res.status(409).json({error:"Substitute teacher or room is already scheduled",details:result.conflict});return res.status(result.kind==="CREATED"?201:200).json({data:result.data});
}));
teacherTimetableRouter.delete("/:organizationId/:schoolId/timetable/exceptions/:exceptionId",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});const result=await withTenantContext(prisma,ctx,tx=>tx.teacherTimetableException.updateMany({where:{id:routeParam(req,"exceptionId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true},data:withoutUndefined({isActive:false})}));if(!result.count)return res.status(404).json({error:"Timetable exception not found"});return res.json({data:{deactivated:true}});
}));


// P21: reusable bell schedules, options endpoint, CSV preview/import/export.
const templatePeriodSchema=z.object({periodNumber:z.number().int().min(1).max(20),startsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endsAt:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),label:z.string().trim().min(1).max(100)}).refine(v=>v.startsAt<v.endsAt,{message:"Period end must follow start"});
const templateSchema=z.object({name:z.string().trim().min(2).max(80),description:z.string().trim().max(300).optional(),periods:z.array(templatePeriodSchema).min(1).max(20)}).refine(v=>new Set(v.periods.map(p=>p.periodNumber)).size===v.periods.length,{message:"Period numbers must be unique"});
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/options",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const academicYearId=String(req.query.academicYearId||"");if(!academicYearId)return res.status(400).json({error:"academicYearId is required"});
 const data=await withTenantContext(prisma,ctx,async tx=>{const [assignments,rooms]=await Promise.all([tx.teacherAssignment.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId,isActive:true},select:{id:true,staffMemberId:true,gradeLevelId:true,sectionName:true},orderBy:[{gradeLevelId:"asc"},{sectionName:"asc"}],take:1000}),tx.schoolRoom.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true},select:{id:true,code:true,name:true,roomType:true},orderBy:{code:"asc"},take:500})]);const staffIds=[...new Set(assignments.map(a=>a.staffMemberId))];const staff=await tx.staffMember.findMany({where:{id:{in:staffIds},organizationId:ctx.organizationId,schoolId:ctx.schoolId},select:{id:true,firstName:true,lastName:true,preferredName:true}});const staffById=new Map(staff.map(v=>[v.id,v]));return {assignments:assignments.map(a=>({id:a.id,gradeLevelId:a.gradeLevelId,sectionName:a.sectionName,staffMember:staffById.get(a.staffMemberId)||{firstName:"Unknown"}})),rooms};});return res.json({data});
}));
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/templates",asyncRoute(async(req,res)=>{const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});const data=await withTenantContext(prisma,ctx,tx=>tx.bellScheduleTemplate.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true},orderBy:{name:"asc"},take:100}));return res.json({data});}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/templates",asyncRoute(async(req,res)=>{const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});const parsed=templateSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Invalid bell schedule template",details:parsed.error.flatten()});const data=await withTenantContext(prisma,ctx,tx=>tx.bellScheduleTemplate.create({data:withoutUndefined({...parsed.data,organizationId:ctx.organizationId,schoolId:ctx.schoolId,createdBy:ctx.userId})}).catch(e=>{if(hasErrorCode(e,"P2002"))return null;throw e;}));if(!data)return res.status(409).json({error:"A template with this name already exists"});return res.status(201).json({data});}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/templates/:templateId/apply",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});
 const input=z.object({academicYearId:z.string().min(1),teacherAssignmentIds:z.array(z.string().min(1)).min(1).max(100),days:z.array(z.number().int().min(1).max(7)).min(1).max(7),subjectName:z.string().trim().min(1).max(100).optional(),room:z.string().trim().max(50).optional(),effectiveFrom:dateSchema.optional(),effectiveTo:dateSchema.optional()}).refine(v=>!v.effectiveFrom||!v.effectiveTo||v.effectiveFrom<=v.effectiveTo).safeParse(req.body);if(!input.success)return res.status(400).json({error:"Invalid template application",details:input.error.flatten()});
 const result=await withTenantContext(prisma,ctx,async tx=>{const template=await tx.bellScheduleTemplate.findFirst({where:{id:routeParam(req,"templateId"),organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true}});if(!template)return {kind:"NOT_FOUND" as const};const periods=template.periods as {periodNumber:number;startsAt:string;endsAt:string;label:string}[];const total=periods.length*input.data.days.length*input.data.teacherAssignmentIds.length;if(total>500)return {kind:"TOO_MANY" as const};await acquireTimetableWriteLock(tx,ctx,input.data.academicYearId);const assignments=await tx.teacherAssignment.findMany({where:{id:{in:input.data.teacherAssignmentIds},organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:input.data.academicYearId,isActive:true},select:{id:true,staffMemberId:true}});if(assignments.length!==new Set(input.data.teacherAssignmentIds).size)return {kind:"INVALID_ASSIGNMENT" as const};const rows:StagedSlot[]=[];for(const assignment of assignments)for(const day of input.data.days)for(const period of periods)rows.push({staffMemberId:assignment.staffMemberId,teacherAssignmentId:assignment.id,academicYearId:input.data.academicYearId,dayOfWeek:day,periodNumber:period.periodNumber,startsAt:period.startsAt,endsAt:period.endsAt,subjectName:period.label,room:input.data.room||null,effectiveFrom:input.data.effectiveFrom||undefined,effectiveTo:input.data.effectiveTo||undefined});const staged:StagedSlot[]=[];for(const [index,row] of rows.entries()){const i=index;const canonical=await canonicalRoomCode(tx,ctx,row.room);if(canonical==="__INVALID_ROOM_CODE__")return {kind:"INVALID_ROOM" as const};row.room=canonical||null;const conflict=await findSlotConflict(tx,ctx,row);if(conflict)return {kind:"CONFLICT" as const,row:i+1,conflict};const duplicate=staged.find(v=>v.dayOfWeek===row.dayOfWeek&&clockRangesOverlap(row.startsAt,row.endsAt,v.startsAt,v.endsAt)&&dateRangesOverlap(row.effectiveFrom,row.effectiveTo,v.effectiveFrom,v.effectiveTo)&&(v.staffMemberId===row.staffMemberId||(!!row.room&&!!v.room&&row.room===v.room)));if(duplicate)return {kind:"DUPLICATE" as const,row:i+1};staged.push(row);}const created=await tx.teacherTimetableSlot.createMany({data:rows.map(row=>withoutUndefined({...withoutStaffMemberId(row),organizationId:ctx.organizationId,schoolId:ctx.schoolId,createdBy:ctx.userId,room:row.room??null,effectiveFrom:row.effectiveFrom?new Date(row.effectiveFrom):null,effectiveTo:row.effectiveTo?new Date(row.effectiveTo):null}))});return {kind:"CREATED" as const,count:created.count};});
 if(result.kind==="NOT_FOUND")return res.status(404).json({error:"Template not found"});if(result.kind==="TOO_MANY")return res.status(400).json({error:"Template application exceeds 500 slots"});if(result.kind==="INVALID_ASSIGNMENT")return res.status(400).json({error:"Every teacher assignment must be active in this school and academic year"});if(result.kind==="INVALID_ROOM")return res.status(400).json({error:"Room must be an active canonical room code"});if(result.kind==="CONFLICT"||result.kind==="DUPLICATE")return res.status(409).json({error:"Template application has a timetable conflict",details:result});return res.status(201).json({data:result});
}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/slots/csv/preview",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});const body=z.object({csv:z.string().min(1).max(1_000_000)}).safeParse(req.body);if(!body.success)return res.status(400).json({error:"csv string is required",details:body.error.flatten()});const parsed=parseTimetableCsv(body.data.csv);const errors=[...parsed.errors];const valid:z.infer<typeof slotSchema>[]=[];for(const [index,row] of parsed.rows.entries()){const i=index;const candidate={teacherAssignmentId:row.teacherAssignmentId,academicYearId:row.academicYearId,dayOfWeek:Number(row.dayOfWeek),periodNumber:Number(row.periodNumber),startsAt:row.startsAt,endsAt:row.endsAt,subjectName:row.subjectName,room:row.room||undefined,effectiveFrom:row.effectiveFrom||undefined,effectiveTo:row.effectiveTo||undefined};const checked=slotSchema.safeParse(candidate);if(!checked.success)errors.push({row:i+2,message:checked.error.issues.map(issue=>`${issue.path.join(".")}: ${issue.message}`).join("; ")});else valid.push(checked.data);}return res.json({data:{valid:errors.length===0,validRows:valid.length,errors,rows:errors.length?[]:valid}});
}));
teacherTimetableRouter.post("/:organizationId/:schoolId/timetable/slots/csv/import",asyncRoute(async(req,res)=>{
 const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});const body=z.object({csv:z.string().min(1).max(1_000_000)}).safeParse(req.body);if(!body.success)return res.status(400).json({error:"csv string is required"});const parsed=parseTimetableCsv(body.data.csv);if(parsed.errors.length)return res.status(400).json({error:"CSV validation failed",details:parsed.errors});const rows:SlotInput[]=[];const errors:Array<{row:number;message:string}>=[];for(const [index,row] of parsed.rows.entries()){const i=index;const checked=slotSchema.safeParse({teacherAssignmentId:row.teacherAssignmentId,academicYearId:row.academicYearId,dayOfWeek:Number(row.dayOfWeek),periodNumber:Number(row.periodNumber),startsAt:row.startsAt,endsAt:row.endsAt,subjectName:row.subjectName,room:row.room||undefined,effectiveFrom:row.effectiveFrom||undefined,effectiveTo:row.effectiveTo||undefined});if(!checked.success)errors.push({row:i+2,message:checked.error.issues.map(issue=>issue.message).join("; ")});else rows.push(checked.data);}if(errors.length)return res.status(400).json({error:"CSV validation failed",details:errors});
 const result=await withTenantContext(prisma,ctx,async tx=>{const years=[...new Set(rows.map(v=>v.academicYearId))];const academicYearId=years[0];if(years.length!==1||!academicYearId)return {kind:"MULTIPLE_YEARS" as const};await acquireTimetableWriteLock(tx,ctx,academicYearId);const staged:StagedSlot[]=[];for(const [index,item] of rows.entries()){const i=index;const assignment=await tx.teacherAssignment.findFirst({where:{id:item.teacherAssignmentId,organizationId:ctx.organizationId,schoolId:ctx.schoolId,academicYearId:item.academicYearId,isActive:true},select:{id:true,staffMemberId:true}});if(!assignment)return {kind:"INVALID_ASSIGNMENT" as const,row:i+2};const canonical=await canonicalRoomCode(tx,ctx,item.room);if(canonical==="__INVALID_ROOM_CODE__")return {kind:"INVALID_ROOM" as const,row:i+2};const stagedItem:StagedSlot={...item,room:canonical||null,staffMemberId:assignment.staffMemberId};const conflict=await findSlotConflict(tx,ctx,stagedItem);if(conflict)return {kind:"CONFLICT" as const,row:i+2,conflict};const duplicate=staged.find(v=>v.dayOfWeek===item.dayOfWeek&&clockRangesOverlap(item.startsAt,item.endsAt,v.startsAt,v.endsAt)&&dateRangesOverlap(item.effectiveFrom,item.effectiveTo,v.effectiveFrom,v.effectiveTo)&&(v.staffMemberId===assignment.staffMemberId||(!!item.room&&!!v.room&&item.room===v.room)));if(duplicate)return {kind:"DUPLICATE" as const,row:i+2};staged.push(stagedItem);}const created=await tx.teacherTimetableSlot.createMany({data:staged.map(v=>withoutUndefined({...withoutStaffMemberId(v),organizationId:ctx.organizationId,schoolId:ctx.schoolId,createdBy:ctx.userId,room:v.room??null,effectiveFrom:v.effectiveFrom?new Date(v.effectiveFrom):null,effectiveTo:v.effectiveTo?new Date(v.effectiveTo):null}))});return {kind:"IMPORTED" as const,count:created.count};});if(result.kind!=="IMPORTED")return res.status(result.kind==="CONFLICT"||result.kind==="DUPLICATE"?409:400).json({error:"CSV import rejected; no rows were inserted",details:result});return res.status(201).json({data:result});
}));
teacherTimetableRouter.get("/:organizationId/:schoolId/timetable/slots/csv/export",asyncRoute(async(req,res)=>{const ctx=await scope(req,res);if(!ctx)return;if(!await canManageTimetable(ctx.userId,ctx.organizationId,ctx.schoolId))return res.status(403).json({error:"Timetable management permission required"});const rows=await withTenantContext(prisma,ctx,tx=>tx.teacherTimetableSlot.findMany({where:{organizationId:ctx.organizationId,schoolId:ctx.schoolId,isActive:true,...(req.query.academicYearId?{academicYearId:String(req.query.academicYearId)}:{})},orderBy:[{dayOfWeek:"asc"},{startsAt:"asc"}],take:5000}));res.setHeader("Content-Type","text/csv; charset=utf-8");res.setHeader("Content-Disposition","attachment; filename=school-timetable.csv");return res.send(serializeTimetableCsv(rows));}));

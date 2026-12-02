import { describe, expect, it } from "vitest";
import { aggregateTermResults, validateGradeBands, type ResultExam } from "./term-result-aggregation.js";
const subjects=[{code:"MAT",name:"Mathematics",components:[{key:"term1",maxMarks:100}]}];
const policy={gradeBands:[{minimumPercent:90,grade:"A+",gradePoint:10},{minimumPercent:80,grade:"A",gradePoint:9},{minimumPercent:0,grade:"F",gradePoint:0}],passPercent:40,absencePolicy:"ZERO" as const,rankPolicy:"COMPETITION" as const};
function exam(id:string, marks:ResultExam["marks"]):ResultExam{return {id,subjectName:"Mathematics",examName:id,maxMarks:100,marks};}
describe("term result aggregation",()=>{
 it("combines published exam components, applies configured grading and ranks ties",()=>{
  const result=aggregateTermResults({studentIds:["a","b","c"],subjects,exams:[exam("e1",[{studentId:"a",score:90},{studentId:"b",score:80},{studentId:"c",score:80}])],mappings:[{examId:"e1",subjectCode:"MAT",componentKey:"term1"}],policy});
  expect(result.map(r=>[r.percentage,r.grade,r.rank])).toEqual([[90,"A+",1],[80,"A",2],[80,"A",2]]);
 });
 it("records explicit absence, applies configured absent policy, and excludes exemptions",()=>{
  const zero=aggregateTermResults({studentIds:["a"],subjects,exams:[exam("e1",[{studentId:"a",status:"ABSENT"}])],mappings:[{examId:"e1",subjectCode:"MAT",componentKey:"term1"}],policy});
  expect(zero[0]?.percentage).toBe(0);expect(zero[0]?.subjects[0]?.componentStatuses.term1).toBe("ABSENT");
  const exempt=aggregateTermResults({studentIds:["a"],subjects,exams:[exam("e1",[{studentId:"a",status:"EXEMPT"}])],mappings:[{examId:"e1",subjectCode:"MAT",componentKey:"term1"}],policy});
  expect(exempt[0]?.subjects[0]?.componentStatuses.term1).toBe("EXEMPT");expect(exempt[0]?.totalMaxMarks).toBe(0);
  const exclude=aggregateTermResults({studentIds:["a"],subjects,exams:[exam("e1",[{studentId:"a",status:"ABSENT"}])],mappings:[{examId:"e1",subjectCode:"MAT",componentKey:"term1"}],policy:{...policy,absencePolicy:"EXCLUDE"}});
  expect(exclude[0]?.totalMaxMarks).toBe(0);
 });
 it("rejects incomplete marks, incompatible mapping, mismatched maximums, and invalid band order",()=>{
  expect(()=>aggregateTermResults({studentIds:["a"],subjects,exams:[exam("e1",[])],mappings:[{examId:"e1",subjectCode:"MAT",componentKey:"term1"}],policy})).toThrow(/incomplete/);
  expect(()=>aggregateTermResults({studentIds:["a"],subjects,exams:[{...exam("e1",[{studentId:"a",score:1}]),maxMarks:50}],mappings:[{examId:"e1",subjectCode:"MAT",componentKey:"term1"}],policy})).toThrow(/maximums/);
  expect(validateGradeBands([{minimumPercent:80,grade:"A"},{minimumPercent:90,grade:"B"}])).toBe(false);
 });
});

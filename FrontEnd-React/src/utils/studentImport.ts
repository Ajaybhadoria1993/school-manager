import { STATES } from "../constants/schoolOptions";
import { BLOOD_GROUPS, CATEGORIES, GENDERS } from "../constants/students";
import { DISABILITIES, LENIENT_FIELD_RULES, RELIGIONS, STUDENT_FORM_FIELDS, isCustomKey, listFieldNamed, type CustomFieldDef, type ExportColumnKey, type FieldRules, type FormFieldKey } from "../constants/studentFields";
import type { AcademicStructure, ClassItem, ExportColumn, Gender, ImportMatch, ImportMatchRow, ImportNeeds, ImportRowInput, ImportTarget, Relation, SectionItem, SeatsRaised } from "../types";
import { classNumber, needsStream, streamOf } from "./classNumber";
import { customForClass, effectiveRules } from "./fieldRules";
import { sectionedName } from "./academics";
import { checkStudentForm, emptyGuardian, emptyStudentForm, pathOfRule, placeLabel, todayInIndia, toAdmission, type GuardianDraft, type StudentFormValues } from "./students";

// ---------------------------------------------------------------------------------------------------------------------------
// What a file's columns can be. The same columns as the server's template (backend/src/main/students/constants.ts
// STUDENT_SHEET_COLUMNS), plus "Student name" for a sheet that has the whole name in one column, and "Guardian's occupation".
// ---------------------------------------------------------------------------------------------------------------------------

export type ImportField =
  | "admissionNumber"
  | "fullName"
  | "firstName"
  | "lastName"
  | "gender"
  | "dateOfBirth"
  | "className"
  | "stream"
  | "sectionName"
  | "rollNumber"
  | "admissionDate"
  | "fatherName"
  | "fatherMobile"
  | "fatherOccupation"
  | "motherName"
  | "motherMobile"
  | "motherOccupation"
  | "guardianName"
  | "guardianMobile"
  | "guardianRelation"
  | "guardianOccupation"
  | "parentEmail"
  | "address"
  | "area"
  | "city"
  | "state"
  | "pincode"
  | "bloodGroup"
  | "category"
  | "previousSchool"
  | "lastClass"
  | "tcNumber"
  | "tcDate"
  | "aadhaarNumber"
  | "samagraId"
  | "apaarId"
  | "pen"
  | "srNumber"
  | "formNumber"
  | "house"
  | "religion"
  | "nationality"
  | "emergencyMobile"
  | "disability"
  | "medicalNotes"
  | "rteSeat"
  | "bpl"
  | "hosteler"
  | "tuitionOnly"
  | "transportRoute"
  | "transportStop";

/** How a cell of the field is typed in: free text, a day, or one of a list (offered as suggestions while typing). */
export type CellInput = "text" | "date" | "gender" | "class" | "stream" | "section" | "state" | "bloodGroup" | "category" | "relation" | "religion" | "disability" | "yesNo";

export interface FieldDef {
  key: ImportField;
  label: string;
  /** required: needed for every row (only the first name and the class); parent: at least one parent's mobile is needed; optional. */
  kind: "required" | "parent" | "optional";
  /** What to type, shown under the column heading and in Add column. */
  hint: string;
  input: CellInput;
  /** Column titles it is recognised by, written as `headerKey` writes them (lower case, letters and digits only). */
  synonyms: string[];
}

export const IMPORT_FIELDS: readonly FieldDef[] = [
  { key: "admissionNumber", label: "Admission no.", kind: "optional", input: "text", hint: "Your school's own number; empty gets the next one", synonyms: ["admissionno", "admissionnumber", "admno", "admnno", "admissionnum", "srno", "scholarno", "scholarnumber", "regno", "registrationno", "registrationnumber", "enrollmentno", "enrolmentno", "grno", "enrollmentnumber", "enrolmentnumber", "प्रवेशक्रमांक", "प्रवेशसंख्या"] },
  { key: "fullName", label: "Student name (whole)", kind: "optional", input: "text", hint: "The last word becomes the last name", synonyms: ["studentname", "name", "nameofstudent", "fullname", "studentsname", "nameofthestudent", "studentfullname", "pupilname", "candidatename", "childname", "nameofchild", "nameofpupil", "studentsfullname", "छात्रकानाम", "विद्यार्थीकानाम", "नाम"] },
  { key: "firstName", label: "First name", kind: "required", input: "text", hint: "An initial is fine", synonyms: ["firstname", "fname", "givenname", "studentfirstname", "first"] },
  { key: "lastName", label: "Last name", kind: "optional", input: "text", hint: "An initial is fine", synonyms: ["lastname", "lname", "surname", "familyname", "studentlastname", "last"] },
  { key: "gender", label: "Gender", kind: "optional", input: "gender", hint: "Male, Female, Other (M, F, Boy, Girl work)", synonyms: ["gender", "sex", "mf", "boygirl", "gendermf", "लिंग"] },
  { key: "dateOfBirth", label: "Date of birth", kind: "optional", input: "date", hint: "DD-MM-YYYY", synonyms: ["dateofbirth", "dob", "birthdate", "dateofbirthddmmyyyy", "dobddmmyyyy", "birthday", "birthdt", "dateofbirthddmmyy", "जन्मतिथि", "जन्मदिनांक", "जन्मतारीख"] },
  { key: "className", label: "Class", kind: "required", input: "class", hint: "V, 5th, Class 5 or 5-A", synonyms: ["class", "classname", "std", "standard", "grade", "classsection", "classandsection", "currentclass", "admittedclass", "classsec", "classdivision", "classdiv", "classwithsection", "classstd", "कक्षा"] },
  { key: "stream", label: "Stream", kind: "optional", input: "stream", hint: "Class 11 and 12: Science, Commerce...", synonyms: ["stream", "streamname", "group", "subjectgroup", "faculty"] },
  { key: "sectionName", label: "Section", kind: "optional", input: "section", hint: "Chosen for you when empty", synonyms: ["section", "sec", "div", "division", "sectionname", "सेक्शन", "अनुभाग"] },
  { key: "rollNumber", label: "Roll no.", kind: "optional", input: "text", hint: "Up to 12 digits, once in a section", synonyms: ["rollno", "rollnumber", "roll", "rollnum", "रोलनंबर", "अनुक्रमांक"] },
  { key: "admissionDate", label: "Admission date", kind: "optional", input: "date", hint: "DD-MM-YYYY; empty is today", synonyms: ["admissiondate", "dateofadmission", "doa", "joiningdate", "dateofjoining", "admissiondateddmmyyyy"] },
  { key: "fatherName", label: "Father's name", kind: "parent", input: "text", hint: "", synonyms: ["fathersname", "fathername", "father", "nameoffather", "fatherfullname", "parentname", "parentsname", "parentguardianname", "पिताकानाम", "पिता"] },
  { key: "fatherMobile", label: "Father's mobile", kind: "parent", input: "text", hint: "10 digits; +91 or a leading 0 is fine", synonyms: ["fathersmobile", "fathermobile", "fatherphone", "fathersphone", "fathercontact", "fathermobileno", "fathersmobileno", "fathercontactno", "mobile", "mobileno", "phone", "phoneno", "contact", "contactno", "parentmobile", "parentsmobile", "parentphone", "whatsapp", "whatsappno", "contactnumber", "phonenumber", "mobilenumber", "mobno", "mobnumber", "contactno1", "mobile1", "mobileno1", "phone1", "cellno", "cellphone", "parentmobileno", "parentsmobileno", "parentcontact", "parentscontact", "parentcontactno", "parentphoneno", "fathermobilenumber", "fathersmobilenumber", "fathercontactnumber", "fatherscontact", "fatherscontactno", "मोबाइल", "मोबाइलनंबर", "मोबाइलनं", "मोबाइलक्रमांक", "संपर्कनंबर"] },
  { key: "fatherOccupation", label: "Father's occupation", kind: "optional", input: "text", hint: "Farmer, teacher, business...", synonyms: ["fathersoccupation", "fatheroccupation", "fatherprofession", "fathersprofession", "fatherjob", "occupationoffather", "occupation", "parentsoccupation", "parentoccupation", "profession"] },
  { key: "motherName", label: "Mother's name", kind: "parent", input: "text", hint: "", synonyms: ["mothersname", "mothername", "mother", "nameofmother", "motherfullname", "माताकानाम", "माता"] },
  { key: "motherMobile", label: "Mother's mobile", kind: "parent", input: "text", hint: "10 digits", synonyms: ["mothersmobile", "mothermobile", "motherphone", "mothersphone", "mothercontact", "mothermobileno", "mothersmobileno", "mothermobilenumber", "motherscontact", "motherscontactno", "mothercontactno"] },
  { key: "motherOccupation", label: "Mother's occupation", kind: "optional", input: "text", hint: "Homemaker, teacher...", synonyms: ["mothersoccupation", "motheroccupation", "motherprofession", "mothersprofession", "motherjob", "occupationofmother"] },
  { key: "guardianName", label: "Guardian's name", kind: "parent", input: "text", hint: "", synonyms: ["guardiansname", "guardianname", "guardian", "nameofguardian", "localguardian", "अभिभावककानाम", "अभिभावक"] },
  { key: "guardianMobile", label: "Guardian's mobile", kind: "parent", input: "text", hint: "10 digits", synonyms: ["guardiansmobile", "guardianmobile", "guardianphone", "guardiancontact", "guardianmobileno", "guardiancontactno", "guardianphoneno"] },
  { key: "guardianRelation", label: "Guardian's relation", kind: "optional", input: "relation", hint: "Guardian or Other", synonyms: ["guardiansrelation", "guardianrelation", "relation", "relationwithstudent"] },
  { key: "guardianOccupation", label: "Guardian's occupation", kind: "optional", input: "text", hint: "", synonyms: ["guardiansoccupation", "guardianoccupation"] },
  { key: "parentEmail", label: "Parent's email", kind: "optional", input: "text", hint: "Saved for the primary contact", synonyms: ["parentsemail", "parentemail", "email", "emailid", "emailaddress", "fatheremail", "motheremail"] },
  { key: "address", label: "Address", kind: "optional", input: "text", hint: "House and street", synonyms: ["address", "addressline1", "residentialaddress", "permanentaddress", "fulladdress", "homeaddress", "correspondenceaddress", "houseandstreet", "presentaddress", "localaddress", "currentaddress", "पता"] },
  { key: "area", label: "Area or landmark", kind: "optional", input: "text", hint: "Colony, area or a landmark", synonyms: ["areaorlandmark", "arealandmark", "area", "landmark", "locality", "colony", "addressline2", "mohalla", "ward"] },
  { key: "city", label: "City", kind: "optional", input: "text", hint: "", synonyms: ["city", "cityorvillage", "town", "village", "cityvillage", "cityortown", "district", "dist", "शहर", "ग्राम", "गांव"] },
  { key: "state", label: "State", kind: "optional", input: "state", hint: "MP, UP, Delhi... work", synonyms: ["state", "statename"] },
  { key: "pincode", label: "PIN code", kind: "optional", input: "text", hint: "6 digits", synonyms: ["pincode", "pin", "pinno", "postalcode", "zip", "zipcode", "postcode"] },
  { key: "bloodGroup", label: "Blood group", kind: "optional", input: "bloodGroup", hint: "B+, B +ve...", synonyms: ["bloodgroup", "blood", "bloodtype"] },
  { key: "category", label: "Category", kind: "optional", input: "category", hint: "General, OBC, SC, ST, EWS", synonyms: ["category", "caste", "castecategory", "socialcategory", "जाति", "श्रेणी", "वर्ग"] },
  { key: "previousSchool", label: "Previous school", kind: "optional", input: "text", hint: "", synonyms: ["previousschool", "lastschool", "previousschoolname", "schoollastattended", "lastschoolattended"] },
  { key: "lastClass", label: "Last class", kind: "optional", input: "text", hint: "The class finished there", synonyms: ["lastclass", "lastclassattended", "previousclass", "classpassed", "lastclasspassed", "lastclassthere"] },
  { key: "tcNumber", label: "TC no.", kind: "optional", input: "text", hint: "", synonyms: ["tcno", "tcnumber", "tc", "transfercertificateno", "transfercertificatenumber", "slcno"] },
  { key: "tcDate", label: "TC date", kind: "optional", input: "date", hint: "DD-MM-YYYY", synonyms: ["tcdate", "dateoftc", "tcissuedate", "transfercertificatedate", "slcdate"] },
  { key: "aadhaarNumber", label: "Aadhaar no.", kind: "optional", input: "text", hint: "12 digits", synonyms: ["aadhaarno", "aadhaarnumber", "aadhaar", "aadharno", "aadharnumber", "aadhar", "adharno", "adhar", "adharnumber", "uid", "uidno", "studentaadhaar", "studentaadhar", "aadharcardno", "aadhaarcardno", "aadharcardnumber", "aadhaarcardnumber", "आधार", "आधारनंबर", "आधारक्रमांक"] },
  { key: "samagraId", label: "Samagra ID", kind: "optional", input: "text", hint: "8 or 9 digits", synonyms: ["samagraid", "samagra", "samagrano", "samagraidno", "samagramemberid", "memberid"] },
  { key: "apaarId", label: "APAAR ID", kind: "optional", input: "text", hint: "12 digits", synonyms: ["apaarid", "apaar", "apaarno", "aparid", "apar", "abcid"] },
  { key: "pen", label: "PEN", kind: "optional", input: "text", hint: "11 digits (UDISE+)", synonyms: ["pen", "penno", "pennumber", "permanenteducationnumber", "udisepen", "studentpen"] },
  { key: "srNumber", label: "SR / Scholar no.", kind: "optional", input: "text", hint: "The old register's number", synonyms: ["srscholarno", "srno", "srnumber", "scholarno", "scholarnumber", "scholarregisterno"] },
  { key: "formNumber", label: "Form no.", kind: "optional", input: "text", hint: "The number of the form in your office file", synonyms: ["formno", "formnumber", "formnum", "formid", "applicationformno", "applicationno", "applicationnumber"] },
  { key: "house", label: "House", kind: "optional", input: "text", hint: "For example Blue House", synonyms: ["house", "housename", "schoolhouse", "studenthouse"] },
  { key: "religion", label: "Religion", kind: "optional", input: "religion", hint: "Hindu, Muslim, Sikh...", synonyms: ["religion", "dharm", "dharma", "धर्म"] },
  { key: "nationality", label: "Nationality", kind: "optional", input: "text", hint: "Indian", synonyms: ["nationality", "citizenship"] },
  { key: "emergencyMobile", label: "Emergency / WhatsApp no.", kind: "optional", input: "text", hint: "10 digits", synonyms: ["emergencywhatsappno", "emergencyno", "emergencynumber", "emergencymobile", "emergencycontact", "emergencycontactno", "whatsappnumber"] },
  { key: "disability", label: "Disability (CWSN)", kind: "optional", input: "disability", hint: "None, or the kind", synonyms: ["disabilitycwsn", "disability", "cwsn", "divyang", "specialneeds", "handicap"] },
  { key: "medicalNotes", label: "Medical / allergy", kind: "optional", input: "text", hint: "", synonyms: ["medicalallergy", "medical", "allergy", "allergies", "medicalconditions", "medicalcondition", "healthissues", "medicalnotes"] },
  { key: "rteSeat", label: "RTE seat", kind: "optional", input: "yesNo", hint: "Yes or No", synonyms: ["rteseat", "rte", "rtestudent", "underrte"] },
  { key: "bpl", label: "BPL", kind: "optional", input: "yesNo", hint: "Yes or No", synonyms: ["bpl", "bplfamily", "bplcard", "belowpovertyline"] },
  { key: "hosteler", label: "Hosteler", kind: "optional", input: "yesNo", hint: "Yes or No", synonyms: ["hosteler", "hosteller", "hostel", "hostelstudent", "hostler"] },
  { key: "tuitionOnly", label: "Tuition only", kind: "optional", input: "yesNo", hint: "Yes or No", synonyms: ["tuitiononly", "onlytuition", "tuitionstudent", "notadmitted", "withoutadmission"] },
  { key: "transportRoute", label: "Transport route", kind: "optional", input: "text", hint: "", synonyms: ["transportroute", "busroute", "route", "vanroute"] },
  { key: "transportStop", label: "Transport stop", kind: "optional", input: "text", hint: "", synonyms: ["transportstop", "busstop", "stop", "pickuppoint", "boardingpoint"] },
];

/** The detail of the school's admission form an import column fills (its needed / optional / hidden rule). */
const RULE_OF_FIELD: Partial<Record<ImportField, FormFieldKey>> = {
  admissionDate: "admissionDate",
  category: "category",
  bloodGroup: "bloodGroup",
  fatherOccupation: "guardianOccupation",
  motherOccupation: "guardianOccupation",
  guardianOccupation: "guardianOccupation",
  address: "addressLine1",
  area: "addressArea",
  city: "addressCity",
  state: "addressState",
  pincode: "addressPincode",
  previousSchool: "previousSchoolName",
  lastClass: "previousSchoolLastClass",
  tcNumber: "previousSchoolTcNumber",
  tcDate: "previousSchoolTcDate",
  aadhaarNumber: "aadhaarNumber",
  samagraId: "samagraId",
  apaarId: "apaarId",
  pen: "pen",
  srNumber: "srNumber",
  formNumber: "formNumber",
  house: "house",
  religion: "religion",
  nationality: "nationality",
  emergencyMobile: "emergencyMobile",
  disability: "disability",
  medicalNotes: "medicalNotes",
  rteSeat: "rteSeat",
  bpl: "bpl",
  hosteler: "hosteler",
  tuitionOnly: "tuitionOnly",
  transportRoute: "transportRoute",
  transportStop: "transportStop",
};

/** The columns the typed table starts with: the ones a sheet has always had, and every detail the school's form needs. */
const TYPED_CORE = new Set<ImportField>(["admissionNumber", "firstName", "lastName", "gender", "dateOfBirth", "className", "sectionName", "rollNumber", "admissionDate", "fatherName", "fatherMobile", "motherName", "motherMobile", "guardianName", "guardianMobile", "guardianRelation", "parentEmail", "address", "city", "state", "pincode", "bloodGroup", "category", "previousSchool", "aadhaarNumber"]);
export function typedTableFields(rules: FieldRules | undefined, forOneClass = false): FieldDef[] {
  return IMPORT_FIELDS.filter((f) => {
    if (f.key === "fullName") return false;
    // A table typed for one class (and section) is told which already: no column to type it in.
    if (forOneClass && (f.key === "className" || f.key === "sectionName" || f.key === "stream")) return false;
    const rule = RULE_OF_FIELD[f.key];
    const mode = rule && rules ? rules[rule] : undefined;
    return mode === "required" || (TYPED_CORE.has(f.key) && mode !== "hidden");
  });
}

export const fieldDef = (key: ImportField) => IMPORT_FIELDS.find((f) => f.key === key)!;

/** Which column of the file each detail comes from (null: the file has none). */
export type ColumnMapping = Record<ImportField, number | null>;

/**
 * "Father's Mobile *" -> "fathersmobile": how a column title is compared with the names a field is known by. A title with English and
 * Hindi in it is read by its English; one written only in Hindi, by its Hindi letters.
 */
export const headerKey = (title: string) => {
  const text = title.normalize("NFC").toLowerCase();
  return text.replace(/[^a-z0-9]/g, "") || text.replace(/[^\u0900-\u0963]/g, "");
};

export const emptyMapping = () => Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, null])) as ColumnMapping;

/**
 * The detail an export column holds, so a file the school exported (under its own headings) can be uploaded back. Age is not read; the
 * school's own fields are found by `ownColumnsOf`.
 */
const importFieldOfExport = (key: string): ImportField | null =>
  key === "studentName" ? "fullName" : key === "age" || !IMPORT_FIELDS.some((f) => f.key === key) ? null : (key as ExportColumnKey as ImportField);

/**
 * Each field gets the first column whose title it is known by; one column is used once (the first fields in the list win). `own` is
 * the school's export layout: a column under a heading the school chose for a detail is that detail, before any other name is tried,
 * and a column under the heading of one of its own fields is left for that field (`ownColumnsOf`), even when it is a usual name.
 */
export function autoMap(headers: readonly string[], own: readonly ExportColumn[] = []): ColumnMapping {
  const keys = headers.map(headerKey);
  const used = new Set<number>();
  const mapping = emptyMapping();
  for (const column of own) {
    const index = keys.findIndex((key, i) => key === headerKey(column.heading) && !used.has(i));
    if (index < 0) continue;
    if (isCustomKey(column.key)) {
      used.add(index);
      continue;
    }
    const field = importFieldOfExport(column.key);
    if (!field || mapping[field] !== null) continue;
    mapping[field] = index;
    used.add(index);
  }
  // Specific names first ("father's mobile" before the generic "mobile"), then the synonyms in their order. A title not known as it is
  // written is tried again without what it says in brackets ("Name (in capitals)").
  const bare = headers.map((h) => headerKey(h.replace(/\([^)]*\)/g, "")));
  for (const titles of [keys, bare]) {
    for (const field of IMPORT_FIELDS) {
      if (mapping[field.key] !== null) continue;
      for (const synonym of field.synonyms) {
        const index = titles.findIndex((key, i) => key === synonym.normalize("NFC") && !used.has(i));
        if (index >= 0) {
          mapping[field.key] = index;
          used.add(index);
          break;
        }
      }
    }
  }
  // A sheet with first and last name columns does not also need the whole name.
  if (mapping.firstName !== null && mapping.lastName !== null && mapping.fullName !== null) mapping.fullName = null;
  return mapping;
}

/** The detail each column is (the other way round from the mapping), or null for a column that is not imported. */
export function fieldsByColumn(mapping: ColumnMapping, columns: number): (ImportField | null)[] {
  const byColumn: (ImportField | null)[] = Array.from({ length: columns }, () => null);
  for (const field of IMPORT_FIELDS) {
    const column = mapping[field.key];
    if (column !== null && column < columns) byColumn[column] = field.key;
  }
  return byColumn;
}

/** Column `column` is now `field` (or not imported): a field is in one column only, so a column that had it lets it go. */
export function assignColumn(mapping: ColumnMapping, column: number, field: ImportField | null): ColumnMapping {
  const next = { ...mapping };
  for (const f of IMPORT_FIELDS) if (next[f.key] === column) next[f.key] = null;
  if (field) next[field] = column;
  return next;
}

/** 11 or 12 when the cell names Class 11 or 12 (with a stream or section after it or not), else null. */
const seniorOfCell = (value: string): 11 | 12 | null => {
  const first = classTokens(value)[0];
  return first === "11" || first === "12" ? (Number(first) as 11 | 12) : null;
};
/** The cell names Class 11 or 12 and no class of the school taught in a stream: a stream is needed, from the Stream column. */
function needsStreamCell(value: string, classes: readonly ClassItem[]): boolean {
  if (!value || seniorOfCell(value) === null) return false;
  const matched = matchClass(value, classes);
  const klass = matched ? classes.find((c) => c.id === matched.classId) : undefined;
  return !klass || needsStream(klass.name);
}
/** A stream's name compared without case, spaces or marks. */
const streamKey = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
/** The stream class a typed stream means: the same name, or the start of one name when that is clear (at least three letters). */
function findStream(streams: readonly ClassItem[], typed: string): ClassItem | undefined {
  const key = streamKey(typed);
  if (!key) return undefined;
  const keyOf = (c: ClassItem) => streamKey(streamOf(c.name) ?? "");
  for (const word of [key, ...(STREAM_ALIASES[key] ?? [])]) {
    const exact = streams.find((c) => keyOf(c) === word);
    if (exact) return exact;
  }
  const starts = key.length >= 3 ? streams.filter((c) => keyOf(c).startsWith(key)) : [];
  // "Sci" with Science and Science + Maths is Science: the one the others only add to.
  return starts.find((c) => starts.every((other) => keyOf(other).startsWith(keyOf(c))));
}
const STREAM_ALIASES: Record<string, string[]> = {
  pcm: ["sciencemaths", "maths", "science"],
  pcb: ["sciencebiology", "biology", "science"],
  bio: ["biology", "sciencebiology"],
  math: ["maths", "sciencemaths"],
  humanities: ["arts"],
  arts: ["humanities"],
};

/**
 * The columns the table gets, empty, when the file opens, because students need them and the file has none: the name (one column
 * for the whole name), gender, date of birth, class, a parent's name and mobile, the stream when a row names Class 11 or 12 without
 * one, and every detail the school made mandatory (`needs`: Manage fields; the previous school only when a row is of Class 1 to 12).
 * Their empty boxes are red and say what to type, so everything is fixed in the table itself. A section is never needed (a class split
 * into sections gets its students placed in them: `placeInSections`). A file made for one class (`forOneClass`, named
 * `targetName`) is not given a Class or a Stream column: the class is chosen already, and a row that names no class is of it.
 */
export function columnsToAdd(
  mapping: ColumnMapping,
  rows: readonly { cells: string[] }[] = [],
  classes: readonly ClassItem[] = [],
  forOneClass = false,
  needs?: ImportNeeds,
  targetName?: string
): ImportField[] {
  const add: ImportField[] = [];
  if (mapping.fullName === null) {
    if (mapping.firstName === null && mapping.lastName === null) add.push("fullName");
    else {
      if (mapping.firstName === null) add.push("firstName");
      if (mapping.lastName === null) add.push("lastName");
    }
  }
  for (const key of ["gender", "dateOfBirth", "className"] as const) if (mapping[key] === null && !(forOneClass && key === "className")) add.push(key);
  if (mapping.fatherName === null && mapping.motherName === null && mapping.guardianName === null) add.push("fatherName");
  if (mapping.fatherMobile === null && mapping.motherMobile === null && mapping.guardianMobile === null) add.push("fatherMobile");
  // Class 11 and 12 are taught in streams: a file that names them without a stream gets a Stream column, empty, for its red boxes to fill.
  const classColumn = mapping.className;
  if (!forOneClass && mapping.stream === null && classColumn !== null && rows.some((r) => needsStreamCell(tidy(r.cells[classColumn] ?? ""), classes))) add.push("stream");
  if (!needs) return add;
  // What the school made mandatory for the classes of the file.
  const required = new Set<FormFieldKey>();
  for (const name of classNamesIn(mapping, rows, classes, forOneClass ? targetName : undefined)) {
    const rules = effectiveRules(needs.rules, name);
    for (const field of STUDENT_FORM_FIELDS) if (rules[field.key] === "required") required.add(field.key);
  }
  const lacks = (key: ImportField) => mapping[key] === null && !add.includes(key);
  const more = new Set<ImportField>();
  for (const field of IMPORT_FIELDS) {
    const rule = RULE_OF_FIELD[field.key];
    if (rule && rule !== "guardianOccupation" && required.has(rule) && lacks(field.key)) more.add(field.key);
  }
  if (required.has("secondParent")) for (const key of ["fatherName", "motherName"] as const) if (lacks(key)) more.add(key);
  if (required.has("guardianOccupation")) {
    // The occupation of each parent the file (or the table) has a name or a number for.
    for (const { name, mobile, occupation } of PARENT_COLUMNS) {
      const there = [name, mobile].some((key) => mapping[key] !== null || add.includes(key) || more.has(key));
      if (there && lacks(occupation)) more.add(occupation);
    }
  }
  return [...add, ...IMPORT_FIELDS.map((f) => f.key).filter((key) => more.has(key))];
}

const PARENT_COLUMNS = [
  { name: "fatherName", mobile: "fatherMobile", occupation: "fatherOccupation" },
  { name: "motherName", mobile: "motherMobile", occupation: "motherOccupation" },
  { name: "guardianName", mobile: "guardianMobile", occupation: "guardianOccupation" },
] as const;

/** The classes a file's rows are of, by name (as written when the school has no such class); "" when a row names none. */
function classNamesIn(mapping: ColumnMapping, rows: readonly { cells: string[] }[], classes: readonly ClassItem[], targetName?: string): string[] {
  if (targetName) return [targetName];
  const column = mapping.className;
  const cells = column === null ? [""] : [...new Set(rows.map((r) => tidy(r.cells[column] ?? "")))];
  return (cells.length > 0 ? cells : [""]).map((cell) => {
    const matched = cell ? matchClass(cell, classes) : null;
    return classes.find((c) => c.id === matched?.classId)?.name ?? cell;
  });
}

/** The school's own mandatory fields (for the classes of the file) that the file has no column for. */
export function ownColumnsToAdd(
  needs: ImportNeeds,
  have: Record<string, number>,
  mapping: ColumnMapping,
  rows: readonly { cells: string[] }[],
  classes: readonly ClassItem[],
  targetName?: string
): CustomFieldDef[] {
  const names = classNamesIn(mapping, rows, classes, targetName);
  return needs.custom.filter((f) => f.mode === "required" && f.type !== "yesNo" && have[f.key] === undefined && names.some((name) => customForClass([f], name).length > 0));
}

/** A column the table can get: a detail of the list or one of the school's own fields, and the box its value for every row needs. */
export interface ColumnChoice {
  value: string;
  label: string;
  /** One of a list (a dropdown); otherwise text, or a day. */
  list?: readonly string[];
  date?: boolean;
}

/** A stream's class of Class 11 or 12, with the number it is of. */
const streamClassesOf = (classes: readonly ClassItem[], number: number) => classes.filter((c) => classNumber(c.name) === number && streamOf(c.name) !== null);
/** The streams the school has (each once, as written), for the lists a stream is typed from. */
export const streamNames = (classes: readonly ClassItem[]): string[] => [...new Set(classes.flatMap((c) => streamOf(c.name) ?? []))];

/** What a detail's value for every row is chosen from (gender, class, state...), or nothing for free text. */
function listOf(field: ImportField, structure: AcademicStructure): readonly string[] | undefined {
  const lists: Partial<Record<CellInput, readonly string[]>> = {
    state: STATES,
    gender: GENDERS,
    class: structure.classes.map((c) => c.name),
    stream: streamNames(structure.classes),
    bloodGroup: BLOOD_GROUPS,
    category: CATEGORIES,
    relation: ["Guardian", "Other"],
    religion: RELIGIONS,
    disability: DISABILITIES,
    yesNo: ["Yes", "No"],
  };
  return lists[fieldDef(field).input];
}

/** The columns the "+" of the table can add: the details of the list not in the table yet, then the school's own fields not in it yet. */
export function columnChoices(fields: readonly ImportField[], own: readonly CustomFieldDef[], structure: AcademicStructure): ColumnChoice[] {
  return [
    ...fields.map((f) => ({ value: f as string, label: fieldDef(f).label, list: listOf(f, structure), date: fieldDef(f).input === "date" })),
    ...own.map((f) => ({
      value: f.key,
      label: `${f.label} (your own)`,
      list: f.type === "choice" ? f.options : f.type === "yesNo" ? ["Yes", "No"] : undefined,
      date: f.type === "date",
    })),
  ];
}

/**
 * What a heading's list says when the word typed is the name of a field the school already has: a new field of that name would be
 * refused (a field of the list, or one of the school's own, even a switched-off one), so the list shows this note instead of offering
 * it. Nothing (null) when the name is free. Age gets its own words: it is worked out from the date of birth, so it is never uploaded.
 */
export function takenNameNote(word: string, own: readonly CustomFieldDef[]): string | null {
  const name = word.trim().replace(/\s+/g, " ");
  if (!name) return null;
  if (name.toLowerCase() === "age") {
    return "Age is worked out from the Date of birth, so it is not uploaded. To keep the file's ages, add them under another name, for example “Age in file”.";
  }
  const taken = listFieldNamed(name) ?? own.find((f) => f.label.toLowerCase() === name.toLowerCase())?.label;
  return taken ? `“${taken}” is already one of your fields. Choose it from the list, or add yours under another name.` : null;
}

/**
 * Which columns of the file are the school's own fields: a title that is the field's name or its heading in the school's export (a
 * file it exported comes back as it is). A column already read as a detail of the list is left as it is.
 */
export function ownColumnsOf(headers: readonly string[], custom: readonly CustomFieldDef[], exportColumns: readonly ExportColumn[], taken: ReadonlySet<number>): Record<string, number> {
  const keys = headers.map(headerKey);
  const found: Record<string, number> = {};
  for (const field of custom) {
    const names = [field.label, ...exportColumns.filter((c) => c.key === field.key).map((c) => c.heading)].map(headerKey);
    const index = keys.findIndex((key, i) => names.includes(key) && !taken.has(i) && !Object.values(found).includes(i));
    if (index >= 0) found[field.key] = index;
  }
  return found;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Turning what a school typed into what the server takes.
// ---------------------------------------------------------------------------------------------------------------------------

export const tidy = (text: string) => text.trim().replace(/\s+/g, " ");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A real calendar day as "YYYY-MM-DD", or null. */
function isoDay(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * A day typed in a table box, shaped as DD-MM-YYYY while it is typed ("15031998" -> "15-03-1998"). Only digits, and dashes where the
 * mask puts them, are shaped; any other way of writing a day (14/05/2016, 1-5-2016, 14 May 2016) is left for `normaliseDay`.
 */
export function maskDayInput(raw: string): string {
  if (!/^[\d-]*$/.test(raw)) return raw;
  for (let i = 0; i < raw.length; i++) if (raw[i] === "-" && i !== 2 && i !== 5) return raw;
  const d = raw.replace(/-/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  return d.length <= 4 ? `${d.slice(0, 2)}-${d.slice(2)}` : `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`;
}

/**
 * A day as a school writes it, as "YYYY-MM-DD": 14-05-2016, 14/5/16, 14.05.2016 (day first, as in India), 2016-05-14, 14 May 2016,
 * 14-May-16, 14th May 2016, May 14, 2016, 14052016, a day with a time after it, or an Excel day number. Something that is not a day is
 * passed on as it is, so the check says "Choose a valid date of birth".
 */
export function normaliseDay(raw: string): string {
  const typed = tidy(raw);
  if (!typed) return "";
  const value = typed
    .replace(/(\d)(?:T| )\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)? ?(?:am|pm|z)?$/i, "$1")
    .replace(/(\d) ?([-/.]) ?(?=\d|[a-z])/gi, "$1$2")
    .replace(/(\d)(?:st|nd|rd|th)\b/gi, "$1");
  const fullYear = (text: string) => +text + (text.length === 2 ? (+text <= new Date().getFullYear() % 100 ? 2000 : 1900) : 0);
  const monthOf = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (m) return isoDay(+m[1], +m[2], +m[3]) ?? typed;
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(value);
  if (m) {
    // Day first, unless the second number cannot be a month (5/14/2016, as a sheet set to US dates writes it).
    const [day, month] = +m[2] > 12 && +m[1] <= 12 ? [+m[2], +m[1]] : [+m[1], +m[2]];
    return isoDay(fullYear(m[3]), month, day) ?? typed;
  }
  // A month by its name, the day before it (14 May 2016, 14-May-16) or after it (May 14, 2016).
  m = /^(\d{1,2})[-/. ]?([a-z]{3,9})[-/., ]*(\d{4}|\d{2})$/i.exec(value);
  if (m && monthOf(m[2])) return isoDay(fullYear(m[3]), monthOf(m[2]), +m[1]) ?? typed;
  m = /^([a-z]{3,9})[-/. ]*(\d{1,2})[-/., ]+(\d{4}|\d{2})$/i.exec(value);
  if (m && monthOf(m[1])) return isoDay(fullYear(m[3]), monthOf(m[1]), +m[2]) ?? typed;
  // Eight digits with nothing between them: day, month, year (or year, month, day). Seven: a leading zero was lost.
  if (/^\d{7,8}$/.test(value)) {
    const d = value.padStart(8, "0");
    const found = isoDay(+d.slice(4), +d.slice(2, 4), +d.slice(0, 2)) ?? isoDay(+d.slice(0, 4), +d.slice(4, 6), +d.slice(6));
    if (found && found >= "1900-01-01" && found <= "2100-12-31") return found;
  }
  // An Excel day number (days since 30 December 1899), as a CSV saved from Excel can carry.
  if (/^\d{5}$/.test(value) && +value > 1000 && +value < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + +value * 86_400_000).toISOString().slice(0, 10);
  }
  return typed;
}

const genderWords = (list: string[]) => new Set(list.map((w) => w.normalize("NFC")));
const MALE = genderWords(["m", "male", "boy", "b", "man", "ladka", "ladaka", "balak", "पुरुष", "लड़का", "बालक", "छात्र"]);
const FEMALE = genderWords(["f", "female", "girl", "g", "woman", "ladki", "ladaki", "balika", "kanya", "महिला", "लड़की", "बालिका", "स्त्री", "छात्रा", "कन्या"]);
/** "M", "boy", "F.", "ladki", "महिला" -> "Male" / "Female" / "Other"; anything else is passed on for the check to refuse. */
export function normaliseGender(raw: string): string {
  const value = tidy(raw).toLowerCase().normalize("NFC").replace(/\.+$/, "");
  if (!value) return "";
  if (MALE.has(value)) return "Male";
  if (FEMALE.has(value)) return "Female";
  if (["o", "other", "others", "transgender", "t"].includes(value)) return "Other";
  return raw.trim();
}

/** The digits of one number without what stands for India before it: +91, 0091, 091, 91 and a leading 0. */
function nationalDigits(raw: string): string {
  const digits = raw.replace(/\.0+$/, "").replace(/\D/g, "");
  const prefix = ({ 14: "0091", 13: "091", 12: "91", 11: "0" } as Record<number, string>)[digits.length];
  return prefix && digits.startsWith(prefix) ? digits.slice(prefix.length) : digits;
}
const MOBILE_NUMBER = /^[6-9]\d{9}$/;
/** The mobile numbers a box holds: one, or several written together ("98765 43210 / 98123 45678"). Each once. */
export function mobilesIn(raw: string): string[] {
  const parts = raw.split(/[/,;&|\n]| or /i).flatMap((part) => {
    const digits = part.replace(/\D/g, "");
    return digits.length === 20 ? [digits.slice(0, 10), digits.slice(10)] : [part];
  });
  return [...new Set(parts.map(nationalDigits).filter((n) => MOBILE_NUMBER.test(n)))];
}
/** The 10 digits of a box's (first) mobile number; anything that holds none is kept as its digits for the check to refuse. */
export function normaliseMobile(raw: string): string {
  return mobilesIn(raw)[0] ?? nationalDigits(raw);
}

const STATE_ALIASES: Record<string, string> = {
  ap: "Andhra Pradesh", ar: "Arunachal Pradesh", as: "Assam", br: "Bihar", cg: "Chhattisgarh", ct: "Chhattisgarh", chattisgarh: "Chhattisgarh",
  ga: "Goa", gj: "Gujarat", hr: "Haryana", hp: "Himachal Pradesh", jh: "Jharkhand", ka: "Karnataka", kl: "Kerala", mp: "Madhya Pradesh",
  mh: "Maharashtra", mn: "Manipur", ml: "Meghalaya", mz: "Mizoram", nl: "Nagaland", od: "Odisha", or: "Odisha", orissa: "Odisha",
  pb: "Punjab", rj: "Rajasthan", sk: "Sikkim", tn: "Tamil Nadu", tg: "Telangana", ts: "Telangana", tr: "Tripura", up: "Uttar Pradesh",
  uk: "Uttarakhand", ut: "Uttarakhand", uttaranchal: "Uttarakhand", wb: "West Bengal", dl: "Delhi", newdelhi: "Delhi", nctofdelhi: "Delhi",
  jk: "Jammu and Kashmir", jandk: "Jammu and Kashmir", jammukashmir: "Jammu and Kashmir", la: "Ladakh", py: "Puducherry", pondicherry: "Puducherry", ch: "Chandigarh",
  an: "Andaman and Nicobar Islands", ld: "Lakshadweep", dnhdd: "Dadra and Nagar Haveli and Daman and Diu",
};
/** "MP", "m.p.", "madhya pradesh" -> "Madhya Pradesh"; a name not in the list is passed on for the check to refuse. */
export function normaliseState(raw: string): string {
  const key = raw.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
  if (!key) return "";
  return STATES.find((s) => s.toLowerCase().replace(/[^a-z]/g, "") === key) ?? STATE_ALIASES[key] ?? tidy(raw);
}

/** "B +ve", "b positive", "B+" -> "B+". */
export function normaliseBloodGroup(raw: string): string {
  const value = raw.toLowerCase().replace(/\s+/g, "").replace(/(\+ve|positive|pos)$/, "+").replace(/(-ve|negative|neg)$/, "-").toUpperCase();
  if (!value) return "";
  return (BLOOD_GROUPS as readonly string[]).includes(value) ? value : tidy(raw);
}

export function normaliseCategory(raw: string): string {
  const value = tidy(raw).toLowerCase();
  if (!value) return "";
  if (["gen", "general", "open", "unreserved", "ur"].includes(value)) return "General";
  return CATEGORIES.find((c) => c.toLowerCase() === value) ?? tidy(raw);
}

/** The third parent's relation: Guardian unless said otherwise; an uncle or a grandparent is Other. */
function normaliseRelation(raw: string): Relation {
  const value = tidy(raw).toLowerCase();
  if (!value || value === "guardian") return "Guardian";
  if (value === "father") return "Father";
  if (value === "mother") return "Mother";
  return "Other";
}

/** "Yes", "Y", "haan", "1" -> true; "No", "N", "nahi", "0" or empty -> false; anything else is null (the row says "Write Yes or No"). */
export function normaliseYesNo(raw: string): boolean | null {
  const value = tidy(raw).toLowerCase().replace(/\.$/, "");
  if (["yes", "y", "true", "1", "haan", "ha", "han", "hai"].includes(value)) return true;
  if (["", "no", "n", "false", "0", "nahi", "nahin", "na", "-"].includes(value)) return false;
  return null;
}

const RELIGION_ALIASES: Record<string, string> = { hinduism: "Hindu", islam: "Muslim", mohammedan: "Muslim", christianity: "Christian", sikhism: "Sikh", buddhism: "Buddhist", bauddh: "Buddhist", jainism: "Jain", zoroastrian: "Parsi" };
/** "hindu", "Islam" -> "Hindu", "Muslim"; a value not in the list is passed on for the check to refuse. */
export function normaliseReligion(raw: string): string {
  const value = tidy(raw).toLowerCase();
  if (!value) return "";
  return RELIGIONS.find((r) => r.toLowerCase() === value) ?? RELIGION_ALIASES[value] ?? tidy(raw);
}

/** "no", "nil", "NA" -> "None"; the kinds of the list without regard to case; anything else is passed on for the check to refuse. */
export function normaliseDisability(raw: string): string {
  const value = tidy(raw).toLowerCase();
  if (!value) return "";
  if (["none", "no", "nil", "na", "n/a", "-", "not applicable"].includes(value)) return "None";
  return DISABILITIES.find((d) => d.toLowerCase() === value) ?? tidy(raw);
}

/** A number kept as text (Aadhaar, Samagra, APAAR, PEN): the spaces and dashes between its digits, and a ".0" from Excel, are dropped. */
const idDigits = (raw: string) => {
  const value = tidy(raw).replace(/\.0+$/, "");
  return /^[\d\s-]+$/.test(value) ? value.replace(/[\s-]/g, "") : value;
};

// ---------------------------------------------------------------------------------------------------------------------------
// Classes and sections: "V", "5th", "Std 5", "Class-5", "5-A", "LKG B" -> a class (and section) of the school.
// ---------------------------------------------------------------------------------------------------------------------------

const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12" };
const PRE_PRIMARY: Record<string, string> = {
  "pre nursery": "pre nursery", prenursery: "pre nursery", pn: "pre nursery", playgroup: "pre nursery", "play group": "pre nursery", pg: "pre nursery",
  nursery: "nursery", nur: "nursery",
  "k g 1": "lkg", "kg i": "lkg", "k g i": "lkg", "k g 2": "ukg", "kg ii": "ukg", "k g ii": "ukg",
  lkg: "lkg", "l k g": "lkg", "lower kg": "lkg", "kg 1": "lkg", kg1: "lkg", "jr kg": "lkg", "junior kg": "lkg",
  ukg: "ukg", "u k g": "ukg", "upper kg": "ukg", "kg 2": "ukg", kg2: "ukg", "sr kg": "ukg", "senior kg": "ukg",
};

const NUMBER_WORDS: Record<string, string> = Object.fromEntries(
  ["one first", "two second", "three third", "four fourth", "five fifth", "six sixth", "seven seventh", "eight eighth", "nine ninth", "ten tenth", "eleven eleventh", "twelve twelfth"].flatMap(
    (pair, i) => pair.split(" ").map((word) => [word, String(i + 1)])
  )
);

/** Words around a class's number that are not part of it, wherever they stand ("Class 5", "5th Std"). */
const CLASS_WORDS = new Set(["class", "std", "standard", "grade", "cls"]);

/** The words of a class name, compared without "Class", "Std", ordinals (also written apart, "5 th"), roman numbers and spelling differences. */
function classTokens(text: string): string[] {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const kept = words.filter((word, i) => !CLASS_WORDS.has(word) && !(/^(st|nd|rd|th)$/.test(word) && /^\d{1,2}$/.test(words[i - 1] ?? "")));
  // The first word as a number ("05", "Five", "Fifth"), and a section written onto it ("5A", "VB", "LKGA") as a word of its own.
  const rest = kept.flatMap((word, i) => {
    if (i > 0) return [word];
    if (NUMBER_WORDS[word]) return [NUMBER_WORDS[word]];
    const joined =
      /^(\d{1,2})([a-z])$/.exec(word) ?? (ROMAN[word] ? null : /^(xii|xi|x|ix|viii|vii|vi|iv|v|iii|ii|i)([a-h])$/.exec(word)) ?? /^(lkg|ukg)([a-h])$/.exec(word);
    return (joined ? [joined[1], joined[2]] : [word]).map((w) => w.replace(/^0+(?=\d)/, ""));
  });
  return rest.map((word, i) => {
    const ordinal = /^(\d{1,2})(st|nd|rd|th)$/.exec(word);
    if (ordinal) return ordinal[1];
    return i === 0 && ROMAN[word] ? ROMAN[word] : word;
  });
}
const keyOfTokens = (tokens: string[]) => {
  const joined = tokens.join(" ");
  return PRE_PRIMARY[joined] ?? joined;
};
export const classKey = (text: string) => keyOfTokens(classTokens(text));

/** The section named in a value such as "A", "Sec A", "Section-A"; compared without regard to case. */
const sectionKey = (text: string) => text.toLowerCase().replace(/^(section|sec|div|division)\b/, "").replace(/[^a-z0-9]/g, "");

/**
 * The class a value of the file's Class column means, and the section when the value carries one ("5-A", "V B", "LKG A"): the whole
 * value is tried first, then all but its last word as the class and the last word as one of that class's sections. When that last word
 * is no section of the class ("5-C"), the class is still right: `unknownSection` is the word as written, for the row to say so.
 */
export function matchClass(value: string, classes: readonly ClassItem[]): { classId: string; sectionId: string | null; unknownSection?: string } | null {
  const tokens = classTokens(value);
  if (tokens.length === 0) return null;
  const whole = keyOfTokens(tokens);
  const direct = classes.find((c) => classKey(c.name) === whole);
  if (direct) return { classId: direct.id, sectionId: null };
  if (tokens.length > 1) {
    const klass = classes.find((c) => classKey(c.name) === keyOfTokens(tokens.slice(0, -1)));
    if (!klass) return null;
    const section = klass.sections.find((s) => sectionKey(s.name) === tokens[tokens.length - 1]);
    if (section) return { classId: klass.id, sectionId: section.id };
    return { classId: klass.id, sectionId: null, unknownSection: value.split(/[^A-Za-z0-9]+/).filter(Boolean).at(-1) ?? "" };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// One row of the file as an admission, with what is wrong with it and in which columns.
// ---------------------------------------------------------------------------------------------------------------------------

/**
 * A problem of a row: the column the person fixes it in (its label), the message, and the fields whose cells are marked (a detail of
 * the list, or the key of one of the school's own fields).
 */
export interface RowProblem {
  label: string;
  message: string;
  fields: string[];
}

export type GuardianSource = "father" | "mother" | "guardian";

export interface PreparedRow {
  row: number;
  name: string;
  classLabel: string;
  parentLabel: string;
  classId: string;
  sectionId: string | null;
  /**
   * Set when the class is split into sections and the file gives none of them: `word` is what the file says ("" when nothing, "C"
   * when the class has no such section). `placeInSections` then gives the row its section.
   */
  autoSection: { word: string } | null;
  /** What is sent to the server. */
  input: ImportRowInput;
  /** What stops the row: no name, no class (or a stream, section or class the file is not for). Only a row with none is uploaded. */
  problems: RowProblem[];
  /**
   * Details that are missing or wrong (2026-12-17, the owner's rule: an upload is never stopped by them): the row is uploaded without
   * them, a wrong value is left out by the server, and the student's page lists what is still to be filled in.
   */
  gaps: RowProblem[];
  warnings: string[];
  /** Where each guardian of the body came from, to name a problem by its column ("Father's mobile"). */
  guardianSources: GuardianSource[];
  /** The columns whose boxes are empty although the school made them mandatory: the page offers to fill them together. */
  lacking?: string[];
  /** The parent's mobile behind each empty occupation: a parent the school has is not asked (`forgiveKnownParents`). */
  occupationOf?: Partial<Record<ImportField, string>>;
  /** The row names a stream of Class 11 or 12 the school does not have ("" when the school has none and the row names none). */
  streamAsk?: { number: 11 | 12; asked: string };
}

const ADMISSION_NUMBER = /^[A-Z0-9][A-Z0-9 /._-]{0,29}$/;
export const ADMISSION_NUMBER_MESSAGE = "Use letters, digits and / - . _ in the admission number (up to 30)";

const PATH_FIELDS: Record<string, ImportField[]> = {
  admissionNumber: ["admissionNumber"],
  gender: ["gender"],
  dateOfBirth: ["dateOfBirth"],
  admissionDate: ["admissionDate"],
  classId: ["className"],
  // The section is typed in its own column (the class itself is right).
  sectionId: ["sectionName"],
  rollNumber: ["rollNumber"],
  guardians: ["fatherName", "fatherMobile", "motherName", "motherMobile", "guardianName", "guardianMobile"],
  "address.line1": ["address"],
  "address.line2": ["area"],
  "address.city": ["city"],
  "address.state": ["state"],
  "address.pincode": ["pincode"],
  bloodGroup: ["bloodGroup"],
  category: ["category"],
  "previousSchool.name": ["previousSchool"],
  "previousSchool.lastClass": ["lastClass"],
  "previousSchool.tcNumber": ["tcNumber"],
  "previousSchool.tcDate": ["tcDate"],
  aadhaarNumber: ["aadhaarNumber"],
  samagraId: ["samagraId"],
  apaarId: ["apaarId"],
  pen: ["pen"],
  srNumber: ["srNumber"],
  formNumber: ["formNumber"],
  house: ["house"],
  religion: ["religion"],
  nationality: ["nationality"],
  emergencyMobile: ["emergencyMobile"],
  disability: ["disability"],
  medicalNotes: ["medicalNotes"],
  rteSeat: ["rteSeat"],
  bpl: ["bpl"],
  hosteler: ["hosteler"],
  tuitionOnly: ["tuitionOnly"],
  transportRoute: ["transportRoute"],
  transportStop: ["transportStop"],
};
const GUARDIAN_FIELDS: Record<GuardianSource, Partial<Record<string, ImportField>>> = {
  father: { mobile: "fatherMobile", name: "fatherName", email: "parentEmail", occupation: "fatherOccupation" },
  mother: { mobile: "motherMobile", name: "motherName", email: "parentEmail", occupation: "motherOccupation" },
  guardian: { mobile: "guardianMobile", name: "guardianName", relation: "guardianRelation", email: "parentEmail", occupation: "guardianOccupation" },
};

/** The fields a problem's path ("guardians.1.mobile", "address.city") is about, so their cells can be marked. */
export function fieldsOf(path: string, sources: readonly GuardianSource[], wholeName: boolean): ImportField[] {
  if (path === "firstName" || path === "lastName") return wholeName ? ["fullName"] : [path];
  const guardian = /^guardians\.(\d+)\.(\w+)$/.exec(path);
  if (guardian) {
    const field = GUARDIAN_FIELDS[sources[Number(guardian[1])] ?? "father"][guardian[2]];
    return field ? [field] : [];
  }
  return PATH_FIELDS[path] ?? [];
}

/** A problem's path ("guardians.1.mobile") as the column the person fixes it in ("Mother's mobile"). */
export function labelOf(path: string, sources: readonly GuardianSource[], wholeName: boolean): string {
  if (path === "guardians") return "Parents";
  if (path === "") return "Row";
  const fields = fieldsOf(path, sources, wholeName);
  if (fields[0] === "fullName") return "Student name";
  return fields.length > 0 ? fieldDef(fields[0]).label : path;
}

/** A problem as the server or the form's rules name it (by path), for the screen. */
export const problemOf = (path: string, message: string, sources: readonly GuardianSource[], wholeName: boolean): RowProblem => ({
  label: labelOf(path, sources, wholeName),
  message,
  fields: fieldsOf(path, sources, wholeName),
});

/** A column of the school's own field in the table: which field, in which column. */
export interface OwnColumn {
  field: CustomFieldDef;
  column: number;
}

/**
 * One row of the file as an admission. Each value is cleaned the way a person would read it (a day, a gender, a state, a mobile number),
 * the class and section are matched to the school's ("V", "5-A"), the parents become guardians (the first with a mobile number is the
 * primary contact), and the row is checked with the admission form's own rules and words (`checkStudentForm`), so the screen can say
 * what is wrong, and in which cell, before anything is sent. The server checks every row again.
 * What the school made mandatory (`needs`: Manage fields, by the row's class) is needed of a row as on Add student, as on the server;
 * without `needs` nothing of it is asked. The school's own fields that have a column (`own`) are read by their kind (a day, a
 * number, Yes / No, one of the list) and sent with the row.
 * A file made for one class (`target`): a row that names no class is of it, and when the target has a section, so is its section. A row
 * that names another class (or section) is a problem in its own box, which says what the file is for: a Class 5 file is never
 * admitted into Class 6 by a slip. A target the school no longer has is ignored.
 */
export function prepareRow(
  sheetRow: { row: number; cells: string[] },
  mapping: ColumnMapping,
  structure: AcademicStructure,
  own: readonly OwnColumn[] = [],
  target: ImportTarget | null = null,
  needs?: ImportNeeds
): PreparedRow {
  const get = (field: ImportField) => {
    const column = mapping[field];
    return column !== null ? tidy(sheetRow.cells[column] ?? "") : "";
  };
  const problems: RowProblem[] = [];
  const gaps: RowProblem[] = [];
  const warnings: string[] = [];

  // The name: first and last name columns, or the whole name split at its last word.
  let firstName = get("firstName");
  let lastName = get("lastName");
  const wholeName = mapping.firstName === null && mapping.lastName === null && mapping.fullName !== null;
  if (wholeName) {
    // "Master Rohan Das" is Rohan Das; "Verma, Asha" is Asha Verma.
    const whole = get("fullName")
      .replace(/^(master|mast\.|mst\.)\s*/i, "")
      .replace(/^([^,]+),\s*([^,]+)$/, "$2 $1");
    const words = whole.split(" ").filter(Boolean);
    firstName = words.length > 1 ? words.slice(0, -1).join(" ") : (words[0] ?? "");
    lastName = words.length > 1 ? words[words.length - 1] : "";
  }

  // The class, and the section from its column or from the class value ("5-A"). A section written in the class cell that is not the
  // class's ("5-C") is said in that cell, where it is fixed.
  const classValue = get("className");
  let matched = classValue ? matchClass(classValue, structure.classes) : null;
  let klass = matched ? structure.classes.find((c) => c.id === matched!.classId) : undefined;
  // Class 11 and 12 are taught in streams, each its own class ("Class 11 Science"): a cell that names Class 11 or 12 without a stream
  // the school has (11, XII, or the school's own Class 11 as a whole) takes its stream from the Stream column, or from the words after the
  // number. A student is never put in Class 11 as a whole: no stream, or one the school has not, is a problem in the Stream box.
  let streamProblem = false;
  let streamAsk: PreparedRow["streamAsk"];
  const senior = classValue ? seniorOfCell(classValue) : null;
  const targetClass = target ? structure.classes.find((c) => c.id === target.classId) : undefined;
  const targetSection = targetClass && target?.sectionId ? targetClass.sections.find((s) => s.id === target.sectionId) : undefined;
  // A row of a file made for one class: it names no class, or only the number of a stream's class (11, XI) with no stream said.
  const streamSaid = !!get("stream") || (!!classValue && streamOf(classValue) !== null);
  const ofTarget =
    !!targetClass && (!classValue || (senior !== null && !streamSaid && streamOf(targetClass.name) !== null && classNumber(targetClass.name) === senior));
  if (targetClass && ofTarget) {
    klass = targetClass;
    matched = { classId: targetClass.id, sectionId: null };
  } else if (senior !== null && (!klass || needsStream(klass.name))) {
    const streams = streamClassesOf(structure.classes, senior);
    const typed = get("stream");
    const asked = typed || streamOf(classValue) || "";
    const found = asked ? findStream(streams, asked) : undefined;
    const names = streams.map((c) => streamOf(c.name)).join(", ");
    if (found) {
      klass = found;
      matched = { classId: found.id, sectionId: null };
    } else {
      klass = undefined;
      matched = null;
      streamProblem = true;
      if (asked || streams.length === 0) streamAsk = { number: senior, asked };
      problems.push(
        streams.length === 0
          ? { label: "Stream", message: `Class ${senior} is taught in streams, and your school has none yet: add them on the Classes page`, fields: [] }
          : asked
            ? { label: "Stream", message: `Class ${senior} has no stream "${asked}": ${names}`, fields: [typed ? "stream" : "className"] }
            : { label: "Stream", message: `Class ${senior} is taught in streams: type one of ${names}`, fields: ["stream"] }
      );
    }
  }
  let sectionId: string | null = null;
  // A class that is split into sections, and a row that names none of them (no section, or one the class does not have): never a
  // problem. The row is placed in one of the class's sections once the whole file is known (`placeInSections`).
  let autoSection: PreparedRow["autoSection"] = null;
  const sectionValue = get("sectionName") || matched?.unknownSection || "";
  if (targetClass && klass && klass.id !== targetClass.id) {
    problems.push({ label: "Class", message: `This file is for ${targetClass.name}, but this row says "${classValue}"`, fields: ["className"] });
  }
  if (klass) {
    if (targetSection && klass.id === targetClass?.id) {
      // A file made for one section: a row that names none is in it, a row that names another is not this file's.
      const named = sectionValue || klass.sections.find((s) => s.id === matched?.sectionId)?.name || "";
      if (named && sectionKey(named) !== sectionKey(targetSection.name)) {
        problems.push({
          label: "Section",
          message: `This file is for ${sectionedName(klass.name, targetSection.name, klass.sections.length)}, but this row says section ${named}`,
          fields: [get("sectionName") ? "sectionName" : "className"],
        });
      } else sectionId = targetSection.id;
    } else if (sectionValue && klass.sections.length > 0) {
      const section = klass.sections.find((s) => sectionKey(s.name) === sectionKey(sectionValue));
      if (section) sectionId = section.id;
      else autoSection = { word: sectionValue };
    } else if (sectionValue && klass.sections.length === 0) {
      warnings.push(`${klass.name} has no sections: the section in the file (${sectionValue}) is not used.`);
    } else {
      sectionId = matched?.sectionId ?? null;
      if (!sectionId && klass.sections.length > 0) autoSection = { word: "" };
    }
  } else if (classValue && !streamProblem) {
    problems.push({ label: "Class", message: `Your school has no "${classValue}": type one of your classes`, fields: ["className"] });
  }
  const section = klass?.sections.find((s) => s.id === sectionId);

  // Father, mother, guardian: the ones with a name or a number. The first with a valid-looking mobile is the primary contact.
  const sources: GuardianSource[] = [];
  const guardians: GuardianDraft[] = [];
  const parent = (source: GuardianSource, name: string, mobile: string, relation: Relation, occupation: string) => {
    if (!name && !mobile) return;
    sources.push(source);
    const number = normaliseMobile(mobile);
    const second = mobilesIn(mobile)[1];
    if (second) warnings.push(`Two numbers for the ${relation.toLowerCase()}: ${number} is used, ${second} is saved as the other number.`);
    guardians.push({ ...emptyGuardian(false, relation), name, mobile: number, ...(second ? { alternateMobile: second } : {}), occupation });
  };
  parent("father", get("fatherName"), get("fatherMobile"), "Father", get("fatherOccupation"));
  parent("mother", get("motherName"), get("motherMobile"), "Mother", get("motherOccupation"));
  parent("guardian", get("guardianName"), get("guardianMobile"), normaliseRelation(get("guardianRelation")), get("guardianOccupation"));
  const primary = Math.max(0, guardians.findIndex((g) => g.mobile.length === 10));
  if (guardians[primary]) {
    guardians[primary].isPrimary = true;
    guardians[primary].email = get("parentEmail").toLowerCase();
  }

  const values: StudentFormValues = {
    ...emptyStudentForm(),
    firstName,
    lastName,
    gender: normaliseGender(get("gender")) as Gender,
    dateOfBirth: normaliseDay(get("dateOfBirth")),
    admissionDate: normaliseDay(get("admissionDate")),
    classId: klass?.id ?? "",
    sectionId: sectionId ?? "",
    rollNumber: get("rollNumber").replace(/\.0+$/, ""),
    guardians,
    address: { line1: get("address"), line2: get("area"), city: get("city"), state: normaliseState(get("state")), pincode: get("pincode").replace(/\s/g, "") },
    bloodGroup: normaliseBloodGroup(get("bloodGroup")),
    category: normaliseCategory(get("category")),
    previousSchool: { name: get("previousSchool"), lastClass: get("lastClass"), tcNumber: get("tcNumber"), tcDate: normaliseDay(get("tcDate")) },
    aadhaarNumber: idDigits(get("aadhaarNumber")),
    samagraId: idDigits(get("samagraId")),
    apaarId: idDigits(get("apaarId")),
    pen: idDigits(get("pen")),
    srNumber: get("srNumber"),
    formNumber: get("formNumber"),
    house: get("house"),
    religion: normaliseReligion(get("religion")),
    nationality: get("nationality"),
    emergencyMobile: get("emergencyMobile") ? normaliseMobile(get("emergencyMobile")) : "",
    disability: normaliseDisability(get("disability")),
    medicalNotes: get("medicalNotes"),
    transportRoute: get("transportRoute"),
    transportStop: get("transportStop"),
    rteSeat: normaliseYesNo(get("rteSeat")) ?? false,
    bpl: normaliseYesNo(get("bpl")) ?? false,
    hosteler: normaliseYesNo(get("hosteler")) ?? false,
    tuitionOnly: normaliseYesNo(get("tuitionOnly")) ?? false,
  };

  const admissionNumber = get("admissionNumber").toUpperCase();
  if (admissionNumber && !ADMISSION_NUMBER.test(admissionNumber)) gaps.push({ label: "Admission no.", message: ADMISSION_NUMBER_MESSAGE, fields: ["admissionNumber"] });
  // The lists the form offers as a dropdown (its check never sees a value outside them there): the server's words, or what to write.
  if (values.gender && !(GENDERS as readonly string[]).includes(values.gender)) gaps.push({ label: "Gender", message: "Write Male, Female or Other", fields: ["gender"] });
  if (values.address.state && !(STATES as readonly string[]).includes(values.address.state)) gaps.push({ label: "State", message: "Choose a state from the list", fields: ["state"] });
  if (values.bloodGroup && !(BLOOD_GROUPS as readonly string[]).includes(values.bloodGroup)) gaps.push({ label: "Blood group", message: "Choose a blood group from the list", fields: ["bloodGroup"] });
  if (values.category && !(CATEGORIES as readonly string[]).includes(values.category)) gaps.push({ label: "Category", message: "Choose a category from the list", fields: ["category"] });
  if (values.religion && !(RELIGIONS as readonly string[]).includes(values.religion)) gaps.push({ label: "Religion", message: "Choose a religion from the list", fields: ["religion"] });
  if (values.disability && !(DISABILITIES as readonly string[]).includes(values.disability)) gaps.push({ label: "Disability (CWSN)", message: "Choose a disability from the list", fields: ["disability"] });
  for (const key of ["rteSeat", "bpl", "hosteler", "tuitionOnly"] as const) {
    if (normaliseYesNo(get(key)) === null) gaps.push({ label: fieldDef(key).label, message: "Write Yes or No", fields: [key] });
  }

  // What the school made mandatory is needed of this row, by its class.
  const rules = needs ? effectiveRules(needs.rules, klass?.name) : LENIENT_FIELD_RULES;
  const neededOwn = new Set(needs ? customForClass(needs.custom, klass?.name).filter((f) => f.mode === "required" && f.type !== "yesNo").map((f) => f.key) : []);

  // The school's own fields that have a column, read by their kind.
  for (const { field, column } of own) {
    const raw = tidy(sheetRow.cells[column] ?? "");
    if (!raw) continue;
    if (field.type === "yesNo") {
      const yes = normaliseYesNo(raw);
      if (yes === null) gaps.push({ label: field.label, message: "Write Yes or No", fields: [field.key] });
      else values.custom[field.key] = yes;
    } else if (field.type === "date") values.custom[field.key] = normaliseDay(raw);
    else if (field.type === "choice") values.custom[field.key] = field.options.find((o) => o.toLowerCase() === raw.toLowerCase()) ?? raw;
    else if (field.type === "number") values.custom[field.key] = raw.replace(/,/g, "").replace(/\.0+$/, "");
    else values.custom[field.key] = raw;
  }
  // A field with a column, and a mandatory one the file has none for (its column was set to "Not uploaded").
  const ownFields = [
    ...own.map((o) => ({ ...o.field, mode: neededOwn.has(o.field.key) ? ("required" as const) : ("optional" as const) })),
    ...(needs?.custom ?? []).filter((f) => neededOwn.has(f.key) && !own.some((o) => o.field.key === f.key)),
  ];

  // The admission form's own rules, with its words: what the school made mandatory included, and a detail that is given is checked.
  // The class and section problems above already say what is wrong with them.
  const check = { classHasSections: !!klass?.sections.length && !autoSection, admissionDateRequired: false, today: todayInIndia() };
  const errors = checkStudentForm(values, { ...check, rules, custom: ownFields });
  if (guardians.length === 0) errors.guardians = "Add at least one parent with a mobile number";
  const lacking: string[] = [];
  const occupationOf: Partial<Record<ImportField, string>> = {};
  for (const [path, message] of Object.entries(errors)) {
    if (path === "classId" && classValue) continue;
    if (path === "sectionId" && problems.some((p) => p.label === "Section")) continue;
    const ownField = path.startsWith("custom.") ? ownFields.find((f) => `custom.${f.key}` === path) : undefined;
    let problem = ownField ? { label: ownField.label, message, fields: [ownField.key] } : problemOf(path, message, sources, wholeName);
    // Both parents are needed: the red box is the name of the one that is missing.
    const bothParents = path === "guardians" && guardians.length > 0;
    if (bothParents) {
      const missing = (["Father", "Mother"] as const).filter((relation) => !guardians.some((g) => g.relation === relation));
      problem = { ...problem, fields: missing.map((relation) => (relation === "Father" ? "fatherName" : "motherName")) };
    }
    // Only a missing name or class stops the row; everything else is a gap, filled in later.
    (path === "firstName" || path === "classId" || path === "sectionId" ? problems : gaps).push(problem);
    // A mandatory box left empty.
    const occupation = /^guardians\.(\d+)\.occupation$/.exec(path);
    if (!ownField && !occupation && !bothParents && !SCHOOL_PATHS.has(path)) continue;
    for (const field of problem.fields) {
      const column = ownField ? own.find((o) => o.field.key === field)?.column : mapping[field as ImportField];
      if (column !== undefined && column !== null && tidy(sheetRow.cells[column] ?? "")) continue;
      lacking.push(field);
      if (occupation) occupationOf[field as ImportField] = guardians[Number(occupation[1])].mobile;
    }
  }

  const primaryGuardian = guardians[primary];
  return {
    row: sheetRow.row,
    name: `${firstName} ${lastName}`.trim() || "(no name)",
    classLabel: klass ? sectionedName(klass.name, section?.name ?? null, klass.sections.length) : classValue || "(no class)",
    parentLabel: primaryGuardian ? `${primaryGuardian.name || "(no name)"}${primaryGuardian.mobile ? ` · ${primaryGuardian.mobile}` : ""}` : "(no parent)",
    classId: klass?.id ?? "",
    sectionId,
    autoSection,
    input: {
      row: sheetRow.row,
      ...(admissionNumber ? { admissionNumber } : {}),
      student: toAdmission(values, { allowOverCapacity: false, confirmNotDuplicate: false }, ownFields),
    },
    problems,
    gaps,
    warnings,
    guardianSources: sources,
    ...(lacking.length > 0 ? { lacking } : {}),
    ...(Object.keys(occupationOf).length > 0 ? { occupationOf } : {}),
    ...(streamAsk ? { streamAsk } : {}),
  };
}

/** The boxes of an admission a school decides about, by their path. */
const SCHOOL_PATHS = new Set<string>(STUDENT_FORM_FIELDS.map((f) => pathOfRule(f.key)));

/** The details that are often the same for many students, so one value can fill every empty box (never a name or an ID number). */
export const FILL_TOGETHER: ReadonlySet<string> = new Set<ImportField>([
  "admissionDate", "category", "address", "area", "city", "state", "pincode", "previousSchool", "lastClass", "tcDate", "bloodGroup",
  "fatherOccupation", "motherOccupation", "guardianOccupation", "house", "religion", "nationality", "disability", "medicalNotes",
  "transportRoute", "transportStop",

]);

/**
 * A parent the school already has is linked as saved, so their occupation is not asked again: neither of a parent the school has
 * (`known`, by mobile number) nor of one an earlier row of the file brings with it (a brother or sister). Pure.
 */
export function forgiveKnownParents(rows: readonly PreparedRow[], known: ReadonlySet<string>): PreparedRow[] {
  const have = new Set(known);
  return rows.map((row) => {
    const forgiven = Object.entries(row.occupationOf ?? {}).flatMap(([field, mobile]) => (mobile && have.has(mobile) ? [field] : []));
    const gaps = forgiven.length === 0 ? row.gaps : row.gaps.filter((p) => !(p.fields.length === 1 && forgiven.includes(p.fields[0])));
    // Only a row that can be uploaded brings its parents for the rows after it.
    if (row.problems.length === 0) for (const g of row.input.student.guardians) if (g.mobile) have.add(g.mobile);
    return forgiven.length === 0 ? row : { ...row, gaps, lacking: (row.lacking ?? []).filter((f) => !forgiven.includes(f)) };
  });
}

/** Every parent's mobile number of the rows, once each, to ask the school which of them it has. */
export const parentMobilesOf = (rows: readonly PreparedRow[]): string[] => [
  ...new Set(rows.flatMap((r) => r.input.student.guardians.flatMap((g) => (g.mobile && /^\d{10}$/.test(g.mobile) ? [g.mobile] : [])))),
];

/** A stream of Class 11 or 12 that rows of the file name and the school does not have, with those rows. */
export interface MissingStream {
  key: string;
  number: 11 | 12;
  /** As the file writes it; "" when the school has no stream of the class and the rows name none. */
  asked: string;
  rows: number[];
}

export function missingStreams(rows: readonly PreparedRow[]): MissingStream[] {
  const found = new Map<string, MissingStream>();
  for (const row of rows) {
    if (!row.streamAsk) continue;
    const key = `${row.streamAsk.number}:${streamKey(row.streamAsk.asked)}`;
    const have = found.get(key);
    if (have) have.rows.push(row.row);
    else found.set(key, { key, ...row.streamAsk, rows: [row.row] });
  }
  return [...found.values()].sort((a, b) => a.number - b.number || a.asked.localeCompare(b.asked));
}

/**
 * The target as the school still has it: null when the class is gone (made inactive since), and no section when the section is gone.
 * `prepareRow` and the pages read the target through this, so a stale choice never reaches a row.
 */
export function usableTarget(target: ImportTarget | null, classes: readonly ClassItem[]): ImportTarget | null {
  const klass = target ? classes.find((c) => c.id === target.classId) : undefined;
  if (!target || !klass) return null;
  return { classId: klass.id, sectionId: klass.sections.some((s) => s.id === target.sectionId) ? target.sectionId : null };
}

/** Where a file made for one class goes, in words: "Class 5" or "Class 5 - B"; null for a whole-school file. */
export function targetLabel(target: ImportTarget | null, classes: readonly ClassItem[]): string | null {
  const live = usableTarget(target, classes);
  const klass = live ? classes.find((c) => c.id === live.classId) : undefined;
  if (!live || !klass) return null;
  const section = klass.sections.find((s) => s.id === live.sectionId);
  return sectionedName(klass.name, section?.name ?? null, klass.sections.length);
}

/**
 * Joins what each request of one upload raised: a section is listed once, from the seats it had before the first request to the seats it
 * has after the last (the class's seats the same way). Pure: the lists given are not changed.
 */
export function mergeSeatsRaised(into: readonly SeatsRaised[], more: readonly SeatsRaised[]): SeatsRaised[] {
  const merged = into.map((r) => ({ ...r }));
  for (const next of more) {
    const have = merged.find((r) => r.classId === next.classId && r.sectionId === next.sectionId);
    if (!have) {
      merged.push({ ...next });
      continue;
    }
    have.to = next.to;
    if (next.classTo !== null) {
      have.classFrom = have.classFrom ?? next.classFrom;
      have.classTo = next.classTo;
    }
  }
  return merged;
}

/** Names in a sentence, each once: "Class 6", "Class 6 and Class 7", "Class 6, Class 7 and UKG". */
export function joinNames(names: readonly string[]): string {
  const each = [...new Set(names)];
  return each.length <= 1 ? (each[0] ?? "") : `${each.slice(0, -1).join(", ")} and ${each[each.length - 1]}`;
}

/**
 * Gives each row that has no section (`autoSection`) one of its class's sections, so a section is never a reason to stop a row: a
 * file without a Section column, an empty box, or a section the school does not have ("5-C" when Class 5 is A and B). The students are
 * shared between the sections in the order of the file: each goes to the section that has the fewest students (the ones the school
 * already has this year, `loads`, and the rows of the file that name their section, count), a full section only when every one is
 * full (the page then asks about the seats), and the roll number is kept free: a student with roll 1 does not go where roll 1 is taken.
 * Rows that `skip` (a blank row of the typed table, a student the school already has) are left as they are and take no seat.
 * A row that names a section the class does not have says so, and where the student goes. Pure: the rows given are not changed.
 */
export function placeInSections(
  rows: readonly PreparedRow[],
  classes: readonly ClassItem[],
  loads: readonly { sectionId: string; enrolled: number }[],
  skip: (row: number) => boolean = () => false
): PreparedRow[] {
  const rollOf = (r: PreparedRow) => (r.input.student.rollNumber ? String(r.input.student.rollNumber) : undefined);
  const used = new Map<string, number>(loads.map((l) => [l.sectionId, l.enrolled]));
  const rolls = new Map<string, Set<string>>();
  const take = (sectionId: string, roll: string | undefined) => {
    used.set(sectionId, (used.get(sectionId) ?? 0) + 1);
    if (roll) rolls.set(sectionId, (rolls.get(sectionId) ?? new Set<string>()).add(roll));
  };
  // The rows that name their section come first: they are there whatever the order of the file.
  for (const r of rows) if (r.sectionId && !skip(r.row)) take(r.sectionId, rollOf(r));

  return rows.map((r) => {
    if (!r.autoSection || skip(r.row)) return r;
    const klass = classes.find((c) => c.id === r.classId);
    if (!klass || klass.sections.length === 0) return r;
    const roll = rollOf(r);
    const free = (s: SectionItem) => s.capacity === null || (used.get(s.id) ?? 0) < s.capacity;
    let pool = klass.sections.filter(free);
    if (pool.length === 0) pool = [...klass.sections];
    const rollFree = roll ? pool.filter((s) => !rolls.get(s.id)?.has(roll)) : pool;
    if (rollFree.length > 0) pool = rollFree;
    // The fewest students; the first of the class on a tie (they are in the school's order).
    const section = pool.reduce((best, s) => ((used.get(s.id) ?? 0) < (used.get(best.id) ?? 0) ? s : best));
    take(section.id, roll);
    const word = r.autoSection.word;
    return {
      ...r,
      sectionId: section.id,
      classLabel: sectionedName(klass.name, section.name, klass.sections.length),
      // A class with one section is just the class: a section the file names there is not worth a warning.
      warnings: word && klass.sections.length > 1 ? [...r.warnings, `${klass.name} has no section "${word}": the student goes to section ${section.name}.`] : r.warnings,
      input: { ...r.input, student: { ...r.input.student, sectionId: section.id } },
    };
  });
}

/** A row's father's name as it is compared: no case, one space between words; "" when the row has none. */
const fatherKeyOf = (s: { guardians: { relation: string; name: string }[] }) => tidy(s.guardians.find((g) => g.relation === "Father")?.name ?? "").toLowerCase();

/**
 * Problems only the whole file shows: the same student twice (name, birthday and primary mobile), the same admission number twice, the
 * same Aadhaar number twice and a roll number used twice in a section. The later row gets the problem (the server would refuse it
 * anyway). The same student twice is said once, as the same student, not again as a repeated number.
 */
export function crossCheck(rows: readonly PreparedRow[]): Map<number, RowProblem[]> {
  const fathers = new Map<string, { row: number; day: string }[]>();
  const found = new Map<number, RowProblem[]>();
  const add = (row: number, problem: RowProblem) => found.set(row, [...(found.get(row) ?? []), problem]);
  const students = new Map<string, number>();
  const numbers = new Map<string, number>();
  const aadhaars = new Map<string, number>();
  const rolls = new Map<string, number>();
  for (const r of rows) {
    const s = r.input.student;
    const primary = s.guardians.find((g) => g.isPrimary)?.mobile ?? "";
    // With no birthday and no mobile, the father tells children of one name apart; with none of the three, only the class does.
    const bareKey = !isRealDay(s.dateOfBirth) && !primary;
    const who = `${tidy(s.firstName).toLowerCase()} ${tidy(s.lastName).toLowerCase()}|${s.dateOfBirth}|${primary}${bareKey ? (fatherKeyOf(s) ? `|father:${fatherKeyOf(s)}` : `|class:${r.classId}`) : ""}`;
    let earlier = students.get(who);
    if (earlier !== undefined) add(r.row, { label: "Row", message: `The same student as row ${earlier}`, fields: [] });
    else {
      students.set(who, r.row);
      // The same name and the same father is the same child (whatever the class or the mobile), unless both have a birthday and it differs.
      const dad = fatherKeyOf(s);
      const name = `${tidy(s.firstName).toLowerCase()} ${tidy(s.lastName).toLowerCase()}`;
      if (dad && tidy(s.firstName)) {
        const seen = fathers.get(`${name}|${dad}`) ?? [];
        const day = isRealDay(s.dateOfBirth) ? s.dateOfBirth : "";
        const same = seen.find((x) => !x.day || !day || x.day === day);
        if (same) {
          earlier = same.row;
          add(r.row, { label: "Row", message: `The same student as row ${same.row}: the same name and the same father`, fields: [] });
        } else fathers.set(`${name}|${dad}`, [...seen, { row: r.row, day }]);
      }
    }
    const number = r.input.admissionNumber;
    if (number) {
      const before = numbers.get(number);
      if (before !== undefined && earlier === undefined) add(r.row, { label: "Admission no.", message: `Admission number ${number} is also on row ${before}`, fields: ["admissionNumber"] });
      else if (before === undefined) numbers.set(number, r.row);
    }
    const aadhaar = s.aadhaarNumber?.replace(/[\s-]/g, "");
    if (aadhaar && /^\d{12}$/.test(aadhaar)) {
      const before = aadhaars.get(aadhaar);
      if (before !== undefined && earlier === undefined) add(r.row, { label: "Aadhaar no.", message: `Aadhaar number ${aadhaar} is also on row ${before}`, fields: ["aadhaarNumber"] });
      else if (before === undefined) aadhaars.set(aadhaar, r.row);
    }
    if (s.rollNumber) {
      const seat = `${r.classId}|${r.sectionId ?? ""}|${s.rollNumber}`;
      const before = rolls.get(seat);
      if (before !== undefined) add(r.row, { label: "Roll no.", message: `Roll number ${s.rollNumber} is also on row ${before}`, fields: ["rollNumber"] });
      else rolls.set(seat, r.row);
    }
  }
  return found;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The file against the students the school already has: asked once when the file opens, answered by the server.
// ---------------------------------------------------------------------------------------------------------------------------

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRealDay = (value: string) => DAY.test(value) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

/**
 * What is asked about the rows of a file, for ONE request: only what tells one child from another (the name, the birthday, the primary
 * parent's mobile, the school's own admission number, the Aadhaar number), and only for a row that has a name and a real birthday (any
 * other row needs a fix first, and nobody can be matched on it). What a row does not have is left out.
 */
export function matchInputOf(rows: readonly PreparedRow[]): ImportMatchRow[] {
  const asked: ImportMatchRow[] = [];
  for (const r of rows) {
    const s = r.input.student;
    const firstName = tidy(s.firstName);
    const lastName = tidy(s.lastName);
    const fatherName = tidy(s.guardians.find((g) => g.relation === "Father")?.name ?? "");
    const hasDay = isRealDay(s.dateOfBirth);
    if (!firstName || (!hasDay && !fatherName)) continue;
    const mobile = s.guardians.find((g) => g.isPrimary)?.mobile;
    const aadhaar = s.aadhaarNumber?.replace(/[\s-]/g, "");
    asked.push({
      row: r.row,
      firstName,
      lastName,
      ...(hasDay ? { dateOfBirth: s.dateOfBirth } : {}),
      ...(fatherName ? { fatherName } : {}),
      ...(mobile ? { mobile } : {}),
      ...(r.input.admissionNumber ? { admissionNumber: r.input.admissionNumber } : {}),
      ...(aadhaar ? { aadhaarNumber: aadhaar } : {}),
    });
  }
  return asked;
}

const whereIs = (student: ImportMatch["student"]) => placeLabel(student.className ? { className: student.className, sectionName: student.sectionName, sectionCount: student.sectionCount } : null);

/** A row whose student is already in the school: what the table says (a short title, and who they are and where). */
export function alreadyOf(match: ImportMatch): { label: string; detail: string } {
  const { student } = match;
  const who = `${student.name} · ${student.admissionNumber} · ${whereIs(student)}`;
  return student.inactive
    ? { label: "Already in your school, inactive", detail: `${who}. Make them active again instead of admitting them twice` }
    : { label: "Already in your school", detail: who };
}

/** The admission number or the Aadhaar number of ANOTHER child is a problem of that box; null for any other kind of match. */
export function matchProblemOf(match: ImportMatch): RowProblem | null {
  const { student } = match;
  const gone = student.inactive ? ", who is inactive" : "";
  if (match.kind === "number") {
    return { label: "Admission no.", message: `Admission number ${student.admissionNumber} is already ${student.name}'s (${whereIs(student)})${gone}`, fields: ["admissionNumber"] };
  }
  if (match.kind === "aadhaar") {
    return { label: "Aadhaar no.", message: `This Aadhaar number is already ${student.name}'s (${student.admissionNumber}, ${whereIs(student)})${gone}`, fields: ["aadhaarNumber"] };
  }
  return null;
}

/** The same name and birthday, another parent's mobile: a note on the row, which is still uploaded unless the person changes it. */
export function matchNoteOf(match: ImportMatch): string | null {
  if (match.kind !== "maybe") return null;
  const { student } = match;
  return `Maybe the same student as ${student.name} (${student.admissionNumber}, ${whereIs(student)}): the same name and date of birth, but not the same parent's mobile number. Uploaded as a new student unless you change this row.`;
}

/**
 * Inside the file: a row with the same name and birthday as an earlier one but another parent's mobile is a maybe ("Maybe the same
 * student as row 4"). The same student with the same mobile is a problem (`crossCheck`), and twins (another name) are not looked at.
 */
export function lookAlikes(rows: readonly PreparedRow[]): Map<number, string> {
  const notes = new Map<number, string>();
  const first = new Map<string, { row: number; mobiles: Set<string> }>();
  for (const r of rows) {
    const s = r.input.student;
    if (!tidy(s.firstName) || !tidy(s.lastName) || !isRealDay(s.dateOfBirth)) continue;
    const who = `${tidy(s.firstName).toLowerCase()} ${tidy(s.lastName).toLowerCase()}|${s.dateOfBirth}`;
    const mobile = s.guardians.find((g) => g.isPrimary)?.mobile ?? "";
    const seen = first.get(who);
    if (!seen) first.set(who, { row: r.row, mobiles: new Set([mobile]) });
    else {
      if (!seen.mobiles.has(mobile)) notes.set(r.row, `Maybe the same student as row ${seen.row}: the same name and date of birth, but not the same parent's mobile number`);
      seen.mobiles.add(mobile);
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Files.
// ---------------------------------------------------------------------------------------------------------------------------

const csvField = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** A CSV (with a byte-order mark, so Excel reads it as UTF-8) of the file's columns plus a "Problem" column. */
export function problemsCsv(headers: readonly string[], rows: { cells: string[]; problem: string }[]): Blob {
  const lines = [[...headers, "Problem"], ...rows.map((r) => [...r.cells, r.problem])].map((line) => line.map(csvField).join(","));
  return new Blob([String.fromCharCode(0xfeff), lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

/** What is wrong with a picked file before it is sent (the server checks the same and more). */
export function fileProblem(file: File, maxMb: number): string | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) return "This is an old Excel file (.xls). Open it in Excel, choose File > Save As > Excel Workbook (.xlsx), and upload that.";
  if (!name.endsWith(".xlsx") && !name.endsWith(".csv")) return "Upload an Excel file (.xlsx) or a CSV file (.csv).";
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxMb * 1024 * 1024) return `The file is bigger than ${maxMb} MB. Split it into smaller files.`;
  return null;
}

/** Hands a file made in the browser to the browser to save. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A place the rows to upload would fill past its seats: a section, or a class that has no sections. */
export interface OverSeats {
  /** The section's id, or the class's. */
  key: string;
  label: string;
  className: string;
  /** Its seats now, the rows going to it, the seats still free, and the seats it will have once everyone is in. */
  seats: number;
  coming: number;
  seatsLeft: number;
  raisedTo: number;
  /** The class's other sections that have room for some of the extra students (null: no seat limit). */
  elsewhere: { sectionId: string; name: string; free: number | null }[];
  /** The rows going to it, in the file's order. */
  rows: number[];
}

/**
 * Where the rows to upload need more seats than there are this year. Nobody is turned away (the seats are raised to fit them): this says
 * so, and where there is still room in another section of the class, so the extra students may go there instead.
 */
export function overSeats(
  going: readonly PreparedRow[],
  classes: readonly ClassItem[],
  sections: readonly { sectionId: string; capacity: number | null; enrolled: number; seatsLeft: number | null }[],
  enrolledInClass: readonly { classId: string; enrolled: number }[]
): OverSeats[] {
  const rows = new Map<string, number[]>();
  for (const r of going) {
    const klass = classes.find((c) => c.id === r.classId);
    const key = r.sectionId ?? (klass && klass.sections.length === 0 ? klass.id : null);
    if (key) rows.set(key, [...(rows.get(key) ?? []), r.row]);
  }
  const found: OverSeats[] = [];
  for (const klass of classes) {
    if (klass.sections.length === 0) {
      const coming = rows.get(klass.id) ?? [];
      const enrolled = enrolledInClass.find((c) => c.classId === klass.id)?.enrolled ?? 0;
      if (klass.capacity === null || coming.length === 0 || enrolled + coming.length <= klass.capacity) continue;
      const seatsLeft = Math.max(0, klass.capacity - enrolled);
      found.push({ key: klass.id, label: klass.name, className: klass.name, seats: klass.capacity, coming: coming.length, seatsLeft, raisedTo: enrolled + coming.length, elsewhere: [], rows: coming });
      continue;
    }
    for (const section of klass.sections) {
      const coming = rows.get(section.id) ?? [];
      const load = sections.find((s) => s.sectionId === section.id);
      if (!load || load.capacity === null || load.seatsLeft === null || coming.length <= load.seatsLeft) continue;
      const elsewhere = klass.sections.flatMap((other) => {
        const there = sections.find((s) => s.sectionId === other.id);
        if (other.id === section.id || !there) return [];
        const free = there.capacity === null ? null : there.capacity - there.enrolled - (rows.get(other.id)?.length ?? 0);
        return free === null || free > 0 ? [{ sectionId: other.id, name: other.name, free }] : [];
      });
      found.push({
        key: section.id,
        // A class with one section is just the class.
        label: sectionedName(klass.name, section.name, klass.sections.length),
        className: klass.name,
        seats: load.capacity,
        coming: coming.length,
        seatsLeft: load.seatsLeft,
        raisedTo: load.enrolled + coming.length,
        elsewhere,
        rows: coming,
      });
    }
  }
  return found;
}

/** The rows that go to another section when its room is used: the last of the rows that do not fit, as many as it has room for. */
export function rowsToMove(over: OverSeats, free: number | null): number[] {
  const extra = over.coming - over.seatsLeft;
  return over.rows.slice(-Math.min(extra, free ?? extra));
}

/** A row sent to another section of its class (the person's choice on the seats warning); unchanged when the section is not of its class. */
export function inSection(row: PreparedRow, sectionId: string | undefined, classes: readonly ClassItem[]): PreparedRow {
  const klass = sectionId ? classes.find((c) => c.id === row.classId) : undefined;
  const section = klass?.sections.find((s) => s.id === sectionId);
  if (!klass || !section) return row;
  return {
    ...row,
    sectionId: section.id,
    autoSection: null,
    classLabel: sectionedName(klass.name, section.name, klass.sections.length),
    input: { ...row.input, student: { ...row.input.student, sectionId: section.id } },
  };
}

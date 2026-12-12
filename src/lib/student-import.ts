const columns = [
  "name", "email", "admissionNo", "gender", "phone", "rollNumber", "fatherName",
  "motherName", "guardianName", "guardianPhone", "category", "udisePen", "classroomId",
] as const;

type StudentImportColumn = (typeof columns)[number];
type StudentImportRow = Partial<Record<StudentImportColumn, string>>;

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[\s_-]/g, "");
}

const columnNames = new Map(columns.map((column) => [normalizeHeader(column), column]));

export function normalizeStudentImportRow(input: unknown): StudentImportRow {
  const row: StudentImportRow = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return row;

  for (const [header, value] of Object.entries(input)) {
    const column = columnNames.get(normalizeHeader(header));
    if (column && row[column] === undefined && (typeof value === "string" || typeof value === "number")) {
      row[column] = String(value).trim();
    }
  }
  return row;
}

export function parseStudentImportCsv(csv: string): StudentImportRow[] {
  const text = csv.trim();
  const records: string[][] = [];
  let record: string[] = [];
  const cell = /(?:[ \t]*"((?:[^"]|"")*)"[ \t]*|([^",\r\n]*))(,|\r\n?|\n|$)/y;
  while (cell.lastIndex < text.length) {
    const match = cell.exec(text);
    if (!match) throw new Error("Check the CSV for unclosed or misplaced quotation marks.");

    const [, quoted, unquoted, delimiter] = match;
    record.push((quoted === undefined ? unquoted : quoted.replace(/""/g, '"')).trim());
    if (delimiter !== ",") {
      if (record.some(Boolean)) records.push(record);
      record = [];
    }
  }
  if (record.some(Boolean)) records.push([...record, ""]);

  const [headers = [], ...rows] = records;
  const fields = headers.map((header) => columnNames.get(normalizeHeader(header)));
  if (!fields.includes("name") || !fields.includes("email")) {
    throw new Error("Include Name and Email in the CSV header.");
  }
  const definedFields = fields.filter(Boolean);
  if (new Set(definedFields).size !== definedFields.length) {
    throw new Error("Each student field can appear only once in the CSV header.");
  }
  if (rows.length === 0) throw new Error("Add at least one student below the CSV header.");

  return rows.map((cells, index) => {
    if (cells.length > headers.length) {
      throw new Error(`CSV row ${index + 2} has more values than the header.`);
    }
    const row: StudentImportRow = {};
    fields.forEach((field, column) => {
      if (field) row[field] = cells[column] ?? "";
    });
    return row;
  });
}

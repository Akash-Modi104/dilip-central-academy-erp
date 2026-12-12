import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

if (process.env.NODE_ENV === "production") {
  throw new Error("Demo seeding is disabled in production. Use a disposable development database.");
}

const prisma = new PrismaClient();

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function daysAheadISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  console.log("Seeding Dilip Central Academy (Mandu, Ramgarh, Jharkhand) ERP...");

  // Clear in dependency order
  await prisma.auditLog.deleteMany();
  await prisma.expenseRecord.deleteMany();
  await prisma.gatePass.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.libraryIssue.deleteMany();
  await prisma.libraryBook.deleteMany();
  await prisma.certificate.deleteMany();
  await prisma.homeworkSubmission.deleteMany();
  await prisma.homework.deleteMany();
  await prisma.feeReminder.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoiceItem.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.feeStructure.deleteMany();
  await prisma.payrollRecord.deleteMany();
  await prisma.staffLeave.deleteMany();
  await prisma.grade.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.timetableSlot.deleteMany();
  await prisma.classSubject.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.admissionApplication.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.transportRoute.deleteMany();
  await prisma.classroom.deleteMany();
  await prisma.parentProfile.deleteMany();
  await prisma.teacherProfile.deleteMany();
  await prisma.user.deleteMany();
  await prisma.schoolConfig.deleteMany();

  // 1. School Configuration
  await prisma.schoolConfig.create({
    data: {
      id: "default",
      schoolName: "Dilip Central Academy",
      tagline: "Light of Knowledge · English Medium Co-Ed Public School (Est. 2006) · Mandu, Ramgarh, Jharkhand",
      board: "JAC / State Pattern",
      udiseCode: "20241204507",
      affiliationNo: "",
      academicSession: "2026-27",
      address: "Mandu, District - Ramgarh, Jharkhand - 825316",
      phone: "+91 7352164288",
      email: "dilipcentralacademy100@gmail.com",
      principalName: "Dr. Arvind Kumar Sinha",
      lateFinePerDay: 20,
      upiId: "dilipcentral@sbi",
      upiPayeeName: "Dilip Central Academy",
    },
  });

  const passwordHash = hashPassword("password123");

  // 2. Core Users across 7 RBAC roles (fixed deterministic IDs so re-seeds do not log out active demo browsers)
  const principalUser = await prisma.user.create({
    data: {
      id: "usr-demo-principal",
      email: "principal@school.edu.in",
      passwordHash,
      name: "Dr. Arvind Kumar Sinha",
      role: "PRINCIPAL",
      phone: "+91 94311-10000",
    },
  });

  const adminUser = await prisma.user.create({
    data: {
      id: "usr-demo-admin",
      email: "admin@school.edu.in",
      passwordHash,
      name: "Ankit Kumar Verma",
      role: "ADMIN",
      phone: "+91 94311-10001",
    },
  });

  await prisma.user.create({
    data: {
      id: "usr-demo-accountant",
      email: "accountant@school.edu.in",
      passwordHash,
      name: "Rameshwar Prasad Gupta",
      role: "ACCOUNTANT",
      phone: "+91 94311-10002",
    },
  });

  await prisma.user.create({
    data: {
      id: "usr-demo-librarian",
      email: "librarian@school.edu.in",
      passwordHash,
      name: "Sunita Tirkey",
      role: "LIBRARIAN",
      phone: "+91 94311-10003",
    },
  });

  // 3. Teachers
  const t1User = await prisma.user.create({
    data: {
      id: "usr-demo-teacher",
      email: "teacher@school.edu.in",
      passwordHash,
      name: "Prof. Rajeshwar Mahto",
      role: "TEACHER",
      phone: "+91 98351-20001",
    },
  });
  const teacher1 = await prisma.teacherProfile.create({
    data: {
      userId: t1User.id,
      employeeId: "EMP-JH-101",
      department: "Mathematics & CS",
      designation: "PGT Mathematics",
      qualification: "M.Sc. Mathematics, B.Ed.",
      baseSalary: 42000,
      daAllowance: 7500,
      hraAllowance: 6500,
      bankAccount: "SBI-****-4812",
      ifscCode: "SBIN0000167",
      panNumber: "ABCDE1234F",
      status: "ACTIVE",
    },
  });

  const t2User = await prisma.user.create({
    data: {
      email: "meera.sharma@school.edu.in",
      passwordHash,
      name: "Dr. Meera Sharma",
      role: "TEACHER",
      phone: "+91 98351-20002",
    },
  });
  const teacher2 = await prisma.teacherProfile.create({
    data: {
      userId: t2User.id,
      employeeId: "EMP-JH-102",
      department: "Science",
      designation: "HOD Science",
      qualification: "Ph.D. Physics, B.Ed.",
      baseSalary: 46000,
      daAllowance: 8200,
      hraAllowance: 7000,
      bankAccount: "PNB-****-9921",
      ifscCode: "PUNB0123400",
      panNumber: "FGHIJ5678K",
      status: "ACTIVE",
    },
  });

  const t3User = await prisma.user.create({
    data: {
      email: "sanjay.kujur@school.edu.in",
      passwordHash,
      name: "Sanjay Kumar Kujur",
      role: "TEACHER",
      phone: "+91 98351-20003",
    },
  });
  const teacher3 = await prisma.teacherProfile.create({
    data: {
      userId: t3User.id,
      employeeId: "EMP-JH-103",
      department: "Languages & Humanities",
      designation: "TGT Hindi & Social Studies",
      qualification: "M.A. Hindi, B.Ed.",
      baseSalary: 35000,
      daAllowance: 6200,
      hraAllowance: 5500,
      bankAccount: "BOI-****-3110",
      ifscCode: "BKID0004900",
      panNumber: "KLMNO9012P",
      status: "ACTIVE",
    },
  });

  // 4. Classrooms
  const class10A = await prisma.classroom.create({
    data: {
      name: "Class X - A",
      gradeLevel: "Class X",
      section: "A",
      stream: "General (JAC/CBSE)",
      academicYear: "2026-27",
      capacity: 45,
      roomNumber: "Room 201",
      classTeacherId: teacher1.id,
    },
  });

  const class9A = await prisma.classroom.create({
    data: {
      name: "Class IX - A",
      gradeLevel: "Class IX",
      section: "A",
      stream: "General",
      academicYear: "2026-27",
      capacity: 45,
      roomNumber: "Room 104",
      classTeacherId: teacher3.id,
    },
  });

  const class12Sci = await prisma.classroom.create({
    data: {
      name: "Class XII - Science",
      gradeLevel: "Class XII",
      section: "A",
      stream: "Science (PCM)",
      academicYear: "2026-27",
      capacity: 40,
      roomNumber: "Room 301",
      classTeacherId: teacher2.id,
    },
  });

  // 5. Transport Routes (Mandu / Ramgarh local routes)
  const route1 = await prisma.transportRoute.create({
    data: {
      routeCode: "BUS-R1",
      routeName: "Mandu - Kuju - Ara Colliery",
      vehicleNumber: "JH-24-ER-4412",
      driverName: "Binod Yadav",
      driverPhone: "+91 91234-55001",
      stops: "Mandu Bazar, Kuju More, Ara Colliery, Pundi",
      monthlyFee: 1200,
      capacity: 42,
    },
  });

  const route2 = await prisma.transportRoute.create({
    data: {
      routeCode: "BUS-R2",
      routeName: "Mandu - Charhi - Ghatotand",
      vehicleNumber: "JH-24-ER-7789",
      driverName: "Mukesh Oraon",
      driverPhone: "+91 91234-55002",
      stops: "Mandu Block, Charhi, Topa Colliery, Ghatotand",
      monthlyFee: 1400,
      capacity: 40,
    },
  });

  // 6. Parents
  const p1User = await prisma.user.create({
    data: {
      email: "parent@school.edu.in",
      passwordHash,
      name: "Manoj Kumar Mahato",
      role: "PARENT",
      phone: "+91 94315-77001",
    },
  });
  const parent1 = await prisma.parentProfile.create({
    data: {
      userId: p1User.id,
      occupation: "Junior Engineer (Jharkhand PWD)",
      address: "18 Bariatu Housing Colony, Ranchi",
      emergencyPhone: "+91 94315-77099",
    },
  });

  const p2User = await prisma.user.create({
    data: {
      email: "anita.oraon@school.edu.in",
      passwordHash,
      name: "Anita Oraon",
      role: "PARENT",
      phone: "+91 94315-88002",
    },
  });
  const parent2 = await prisma.parentProfile.create({
    data: {
      userId: p2User.id,
      occupation: "Bank Officer (SBI Ranchi)",
      address: "42 Harmu Road, Ranchi",
      emergencyPhone: "+91 94315-88099",
    },
  });

  // 7. Students
  const s1User = await prisma.user.create({
    data: {
      email: "student@school.edu.in",
      passwordHash,
      name: "Aarav Kumar Mahato",
      role: "STUDENT",
      phone: "+91 94315-77010",
    },
  });
  const student1 = await prisma.studentProfile.create({
    data: {
      userId: s1User.id,
      admissionNo: "DCA-2026-001",
      rollNumber: "10A-01",
      dateOfBirth: "2011-04-14",
      gender: "Male",
      address: "Mandu Bazar, Ramgarh, Jharkhand - 825316",
      bloodGroup: "O+",
      fatherName: "Manoj Kumar Mahato",
      motherName: "Kavita Devi",
      guardianName: "Manoj Kumar Mahato",
      guardianPhone: "+91 94315-77001",
      udisePen: "20241204507001",
      apaarId: "914-882-331-001",
      aadhaarMasked: "XXXX-XXXX-4512",
      category: "BC-I",
      religion: "Hindu",
      ekalyanId: "JH-EK-2026-9910",
      boardRegNo: "JAC-RNC-2026-1001",
      classroomId: class10A.id,
      parentId: parent1.id,
      transportRouteId: route1.id,
      enrollmentStatus: "ACTIVE",
    },
  });

  const s2User = await prisma.user.create({
    data: {
      email: "ananya.mahato@school.edu.in",
      passwordHash,
      name: "Ananya Kumari Mahato",
      role: "STUDENT",
      phone: "+91 94315-77011",
    },
  });
  const student2 = await prisma.studentProfile.create({
    data: {
      userId: s2User.id,
      admissionNo: "DCA-2026-002",
      rollNumber: "9A-01",
      dateOfBirth: "2012-09-22",
      gender: "Female",
      address: "Mandu Bazar, Ramgarh, Jharkhand - 825316",
      bloodGroup: "O+",
      fatherName: "Manoj Kumar Mahato",
      motherName: "Kavita Devi",
      guardianName: "Manoj Kumar Mahato",
      guardianPhone: "+91 94315-77001",
      udisePen: "20241204507002",
      apaarId: "914-882-331-002",
      aadhaarMasked: "XXXX-XXXX-4519",
      category: "BC-I",
      religion: "Hindu",
      siblingDiscount: 10,
      advanceCredit: 500,
      classroomId: class9A.id,
      parentId: parent1.id,
      transportRouteId: route1.id,
      enrollmentStatus: "ACTIVE",
    },
  });

  const s3User = await prisma.user.create({
    data: {
      email: "rohan.oraon@school.edu.in",
      passwordHash,
      name: "Rohan Oraon",
      role: "STUDENT",
      phone: "+91 94315-88010",
    },
  });
  const student3 = await prisma.studentProfile.create({
    data: {
      userId: s3User.id,
      admissionNo: "DCA-2026-003",
      rollNumber: "10A-02",
      dateOfBirth: "2011-01-19",
      gender: "Male",
      address: "Kuju More, Mandu, Ramgarh, Jharkhand",
      bloodGroup: "A+",
      fatherName: "Suresh Oraon",
      motherName: "Anita Oraon",
      guardianName: "Anita Oraon",
      guardianPhone: "+91 94315-88002",
      udisePen: "20241204507003",
      apaarId: "914-882-331-003",
      aadhaarMasked: "XXXX-XXXX-7821",
      category: "ST",
      religion: "Sarna",
      ekalyanId: "JH-EK-2026-4420",
      boardRegNo: "JAC-RNC-2026-1002",
      classroomId: class10A.id,
      parentId: parent2.id,
      transportRouteId: route2.id,
      enrollmentStatus: "ACTIVE",
    },
  });

  const s4User = await prisma.user.create({
    data: {
      email: "priya.verma@school.edu.in",
      passwordHash,
      name: "Priya Kumari Verma",
      role: "STUDENT",
      phone: "+91 94315-99010",
    },
  });
  const student4 = await prisma.studentProfile.create({
    data: {
      userId: s4User.id,
      admissionNo: "DCA-2026-004",
      rollNumber: "10A-03",
      dateOfBirth: "2011-07-08",
      gender: "Female",
      address: "Charhi Road, Mandu, Ramgarh, Jharkhand",
      bloodGroup: "B+",
      fatherName: "Alok Verma",
      motherName: "Suman Verma",
      guardianName: "Alok Verma",
      guardianPhone: "+91 94315-99001",
      udisePen: "20241204507004",
      apaarId: "914-882-331-004",
      aadhaarMasked: "XXXX-XXXX-6611",
      category: "GENERAL",
      rteQuota: false,
      boardRegNo: "JAC-RNC-2026-1003",
      classroomId: class10A.id,
      enrollmentStatus: "ACTIVE",
    },
  });

  const s5User = await prisma.user.create({
    data: {
      email: "sneha.tigga@school.edu.in",
      passwordHash,
      name: "Sneha Tigga",
      role: "STUDENT",
      phone: "+91 94315-66010",
    },
  });
  const student5 = await prisma.studentProfile.create({
    data: {
      userId: s5User.id,
      admissionNo: "DCA-2026-005",
      rollNumber: "12S-01",
      dateOfBirth: "2009-03-25",
      gender: "Female",
      address: "Ghatotand, Ramgarh, Jharkhand",
      bloodGroup: "AB+",
      fatherName: "Joseph Tigga",
      motherName: "Martha Tigga",
      guardianName: "Joseph Tigga",
      guardianPhone: "+91 94315-66001",
      udisePen: "20241204507005",
      category: "ST",
      rteQuota: true,
      classroomId: class12Sci.id,
      enrollmentStatus: "ACTIVE",
    },
  });

  // 8. Admissions Applications
  await prisma.admissionApplication.createMany({
    data: [
      {
        applicantName: "Karanveer Singh Munda",
        email: "karanveer.munda@example.in",
        phone: "+91 98355-11001",
        dateOfBirth: "2011-06-15",
        gender: "Male",
        applyingGrade: "Class X",
        fatherName: "Harish Munda",
        motherName: "Sunita Munda",
        guardianName: "Harish Munda",
        guardianPhone: "+91 98355-11001",
        category: "ST",
        aadhaarMasked: "XXXX-XXXX-8192",
        previousSchool: "St. Xavier's High School, Hazaribagh",
        entranceScore: 84,
        notes: "Transferring due to father's posting to Ranchi.",
        status: "PENDING",
      },
      {
        applicantName: "Riya Kumari Barnwal",
        email: "riya.barnwal@example.in",
        phone: "+91 98355-22001",
        dateOfBirth: "2012-02-28",
        gender: "Female",
        applyingGrade: "Class IX",
        fatherName: "Prakash Barnwal",
        motherName: "Neha Barnwal",
        guardianName: "Prakash Barnwal",
        guardianPhone: "+91 98355-22001",
        category: "GENERAL",
        previousSchool: "DAV Public School, Dhanbad",
        entranceScore: 91,
        notes: "Approved in entrance test. Ready to enroll.",
        status: "APPROVED",
        reviewedAt: new Date(),
      },
    ],
  });

  // 9. Subjects
  const math = await prisma.subject.create({
    data: { code: "MATH-101", name: "Mathematics", department: "Mathematics & CS", credits: 4 },
  });
  const science = await prisma.subject.create({
    data: { code: "SCI-102", name: "Science (Physics & Chem)", department: "Science", credits: 4 },
  });
  const hindi = await prisma.subject.create({
    data: { code: "HIN-103", name: "Hindi (Core)", department: "Languages", credits: 4 },
  });
  const english = await prisma.subject.create({
    data: { code: "ENG-104", name: "English Literature", department: "Languages", credits: 4 },
  });
  const sst = await prisma.subject.create({
    data: { code: "SST-105", name: "Social Science", department: "Humanities", credits: 4 },
  });
  const cs = await prisma.subject.create({
    data: { code: "CS-106", name: "Computer Science", department: "Mathematics & CS", credits: 3, isOptional: true },
  });

  await prisma.classSubject.createMany({
    data: [
      { classroomId: class10A.id, subjectId: math.id, teacherId: teacher1.id },
      { classroomId: class10A.id, subjectId: cs.id, teacherId: teacher1.id },
      { classroomId: class10A.id, subjectId: science.id, teacherId: teacher2.id },
      { classroomId: class10A.id, subjectId: hindi.id, teacherId: teacher3.id },
      { classroomId: class10A.id, subjectId: english.id, teacherId: teacher3.id },
      { classroomId: class10A.id, subjectId: sst.id, teacherId: teacher3.id },
      { classroomId: class9A.id, subjectId: math.id, teacherId: teacher1.id },
      { classroomId: class9A.id, subjectId: hindi.id, teacherId: teacher3.id },
      { classroomId: class12Sci.id, subjectId: science.id, teacherId: teacher2.id },
      { classroomId: class12Sci.id, subjectId: math.id, teacherId: teacher1.id },
    ],
  });

  await prisma.timetableSlot.createMany({
    data: [
      { classroomId: class10A.id, subjectId: math.id, teacherId: teacher1.id, dayOfWeek: "MONDAY", startTime: "08:00", endTime: "08:50", room: "Room 201" },
      { classroomId: class10A.id, subjectId: science.id, teacherId: teacher2.id, dayOfWeek: "MONDAY", startTime: "08:55", endTime: "09:45", room: "Science Lab" },
      { classroomId: class10A.id, subjectId: hindi.id, teacherId: teacher3.id, dayOfWeek: "MONDAY", startTime: "10:00", endTime: "10:50", room: "Room 201" },
      { classroomId: class10A.id, subjectId: cs.id, teacherId: teacher1.id, dayOfWeek: "TUESDAY", startTime: "08:00", endTime: "08:50", room: "IT Lab" },
      { classroomId: class10A.id, subjectId: sst.id, teacherId: teacher3.id, dayOfWeek: "TUESDAY", startTime: "08:55", endTime: "09:45", room: "Room 201" },
      { classroomId: class10A.id, subjectId: math.id, teacherId: teacher1.id, dayOfWeek: "WEDNESDAY", startTime: "08:00", endTime: "08:50", room: "Room 201" },
      { classroomId: class10A.id, subjectId: english.id, teacherId: teacher3.id, dayOfWeek: "THURSDAY", startTime: "08:55", endTime: "09:45", room: "Room 201" },
      { classroomId: class10A.id, subjectId: science.id, teacherId: teacher2.id, dayOfWeek: "FRIDAY", startTime: "08:00", endTime: "08:50", room: "Science Lab" },
      { classroomId: class10A.id, subjectId: hindi.id, teacherId: teacher3.id, dayOfWeek: "SATURDAY", startTime: "08:00", endTime: "08:50", room: "Room 201" },
    ],
  });

  // 10. Attendance
  const dates = [daysAgoISO(3), daysAgoISO(2), daysAgoISO(1), daysAgoISO(0)];
  const g10Students = [student1, student3, student4];
  for (let dIdx = 0; dIdx < dates.length; dIdx++) {
    for (let sIdx = 0; sIdx < g10Students.length; sIdx++) {
      let status = "PRESENT";
      if (dIdx === 1 && sIdx === 1) status = "LATE";
      if (dIdx === 2 && sIdx === 2) status = "HALF_DAY";
      await prisma.attendance.create({
        data: {
          studentId: g10Students[sIdx].id,
          classroomId: class10A.id,
          date: dates[dIdx],
          status,
          markedById: t1User.id,
        },
      });
    }
    await prisma.attendance.create({
      data: {
        studentId: student2.id,
        classroomId: class9A.id,
        date: dates[dIdx],
        status: dIdx === 0 ? "ABSENT" : "PRESENT",
        alertSent: dIdx === 0,
        remarks: dIdx === 0 ? "Fever — SMS sent to Manoj Kumar Mahato" : null,
        markedById: t3User.id,
      },
    });
  }

  // 11. Exams & JAC/CBSE Grades
  const exMath = await prisma.exam.create({
    data: {
      title: "Half-Yearly Examination 2026-27",
      term: "Half-Yearly",
      boardPattern: "JAC",
      classroomId: class10A.id,
      subjectId: math.id,
      examDate: daysAgoISO(10),
      maxMarks: 100,
      passingMarks: 33,
      status: "PUBLISHED",
    },
  });
  const exSci = await prisma.exam.create({
    data: {
      title: "Half-Yearly Examination 2026-27",
      term: "Half-Yearly",
      boardPattern: "JAC",
      classroomId: class10A.id,
      subjectId: science.id,
      examDate: daysAgoISO(8),
      maxMarks: 100,
      passingMarks: 33,
      status: "PUBLISHED",
    },
  });
  const exHindi = await prisma.exam.create({
    data: {
      title: "Half-Yearly Examination 2026-27",
      term: "Half-Yearly",
      boardPattern: "JAC",
      classroomId: class10A.id,
      subjectId: hindi.id,
      examDate: daysAgoISO(6),
      maxMarks: 100,
      passingMarks: 33,
      status: "PUBLISHED",
    },
  });
  await prisma.exam.create({
    data: {
      title: "Pre-Board Assessment 2026-27",
      term: "Pre-Board",
      boardPattern: "JAC",
      classroomId: class10A.id,
      subjectId: english.id,
      examDate: daysAheadISO(7),
      maxMarks: 100,
      passingMarks: 33,
      status: "SCHEDULED",
    },
  });

  await prisma.grade.createMany({
    data: [
      { examId: exMath.id, studentId: student1.id, marksObtained: 92, letterGrade: "A1", division: "1st Div", remarks: "Excellent in Trigonometry & Coordinate Geometry.", gradedById: t1User.id },
      { examId: exMath.id, studentId: student3.id, marksObtained: 78, letterGrade: "B1", division: "1st Div", remarks: "Strong problem solving.", gradedById: t1User.id },
      { examId: exMath.id, studentId: student4.id, marksObtained: 68, letterGrade: "B2", division: "1st Div", remarks: "Good progress.", gradedById: t1User.id },
      { examId: exSci.id, studentId: student1.id, marksObtained: 86, letterGrade: "A2", division: "1st Div", remarks: "Well-presented practical diagrams.", gradedById: t2User.id },
      { examId: exSci.id, studentId: student3.id, marksObtained: 84, letterGrade: "A2", division: "1st Div", remarks: "Very good conceptual clarity.", gradedById: t2User.id },
      { examId: exHindi.id, studentId: student1.id, marksObtained: 81, letterGrade: "A2", division: "1st Div", remarks: "Clean Hindi composition.", gradedById: t3User.id },
      { examId: exHindi.id, studentId: student3.id, marksObtained: 75, letterGrade: "B1", division: "1st Div", remarks: "Good grammar.", gradedById: t3User.id },
    ],
  });

  // 12. Fees, Invoices (INR ₹), Itemized Heads, Payments & Bilingual Reminders
  await prisma.feeStructure.createMany({
    data: [
      { title: "Class IX–X Monthly Tuition Fee", gradeLevel: "Class X", category: "TUITION", amount: 1500, frequency: "MONTHLY", includeTransport: true, dueDay: 10 },
      { title: "Class IX Monthly Tuition Fee", gradeLevel: "Class IX", category: "TUITION", amount: 1500, frequency: "MONTHLY", includeTransport: true, dueDay: 10 },
      { title: "Class XI–XII Science Monthly Tuition", gradeLevel: "Class XII", category: "TUITION", amount: 2000, frequency: "MONTHLY", includeTransport: true, dueDay: 10 },
      { title: "Annual Lab & Computer Fee", gradeLevel: "All", category: "LAB", amount: 850, frequency: "ANNUAL", includeTransport: false, dueDay: 10 },
    ],
  });

  const inv1 = await prisma.invoice.create({
    data: {
      invoiceNo: "INV-2026-1001",
      studentId: student1.id,
      title: "Nov 2026 Monthly Tuition + Bus Fee (BUS-R1)",
      category: "TUITION",
      billingMonth: "2026-11",
      amount: 2700,
      discount: 0,
      lateFine: 0,
      paidAmount: 2700,
      dueDate: daysAgoISO(15),
      status: "PAID",
      items: {
        create: [
          { head: "Class X Monthly Tuition Fee", category: "TUITION", amount: 1500 },
          { head: "Transport Fee — BUS-R1 (Mandu - Kuju - Ara)", category: "TRANSPORT", amount: 1200 },
        ],
      },
    },
  });
  await prisma.payment.create({
    data: {
      receiptNo: "RCPT-2026-5001",
      invoiceId: inv1.id,
      amount: 2700,
      method: "UPI",
      reference: "UPI-431982019",
      recordedById: adminUser.id,
    },
  });

  const inv2 = await prisma.invoice.create({
    data: {
      invoiceNo: "INV-2026-1002",
      studentId: student1.id,
      title: "Dec 2026 Tuition + Lab + Bus Fee (BUS-R1)",
      category: "TUITION",
      billingMonth: "2026-12",
      amount: 3550,
      discount: 200,
      lateFine: 0,
      paidAmount: 2000,
      dueDate: daysAheadISO(8),
      status: "PARTIAL",
      items: {
        create: [
          { head: "Class X Monthly Tuition Fee", category: "TUITION", amount: 1500 },
          { head: "Science & Computer Lab Fee", category: "LAB", amount: 850 },
          { head: "Transport Fee — BUS-R1 (Mandu - Kuju - Ara)", category: "TRANSPORT", amount: 1200 },
        ],
      },
    },
  });
  await prisma.payment.createMany({
    data: [
      {
        receiptNo: "RCPT-2026-5002",
        invoiceId: inv2.id,
        amount: 1000,
        method: "CASH",
        reference: "COUNTER-01",
        recordedById: adminUser.id,
      },
      {
        receiptNo: "RCPT-2026-5003",
        invoiceId: inv2.id,
        amount: 1000,
        method: "CHEQUE",
        chequeNo: "CHQ-882410",
        chequeStatus: "PENDING",
        reference: "SBI-RNC-CHQ",
        recordedById: adminUser.id,
      },
    ],
  });

  await prisma.invoice.create({
    data: {
      invoiceNo: "INV-2026-1003",
      studentId: student2.id,
      title: "Dec 2026 Tuition + Bus Fee (BUS-R1, 10% Sibling Disc.)",
      category: "TUITION",
      billingMonth: "2026-12",
      amount: 2700,
      discount: 270,
      lateFine: 0,
      paidAmount: 0,
      dueDate: daysAheadISO(10),
      status: "UNPAID",
      items: {
        create: [
          { head: "Class IX Monthly Tuition Fee", category: "TUITION", amount: 1500 },
          { head: "Transport Fee — BUS-R1 (Mandu - Kuju - Ara)", category: "TRANSPORT", amount: 1200 },
        ],
      },
    },
  });

  const inv4 = await prisma.invoice.create({
    data: {
      invoiceNo: "INV-2026-1004",
      studentId: student3.id,
      title: "Dec 2026 Tuition + Bus Fee (BUS-R2)",
      category: "TUITION",
      billingMonth: "2026-12",
      amount: 2900,
      discount: 0,
      lateFine: 100,
      paidAmount: 0,
      dueDate: daysAgoISO(5),
      status: "OVERDUE",
      items: {
        create: [
          { head: "Class X Monthly Tuition Fee", category: "TUITION", amount: 1500 },
          { head: "Transport Fee — BUS-R2 (Mandu - Charhi - Ghatotand)", category: "TRANSPORT", amount: 1400 },
        ],
      },
    },
  });

  await prisma.feeReminder.create({
    data: {
      invoiceId: inv4.id,
      studentId: student3.id,
      recipient: "Anita Oraon (+91 94315-88002)",
      phone: "919431588002",
      channel: "PORTAL_WHATSAPP",
      templateType: "OVERDUE_1",
      language: "EN",
      message:
        "Dear Parent, Fee Reminder from Dilip Central Academy, Mandu (Ramgarh): Invoice INV-2026-1004 for Rohan Oraon has a pending balance of ₹3,000.00 (incl. ₹100.00 late fine, due " +
        daysAgoISO(5) +
        "). Please pay at the school fee counter.",
      sentById: adminUser.id,
    },
  });

  // 13. Leaves & Jharkhand Payroll
  await prisma.staffLeave.createMany({
    data: [
      {
        teacherId: teacher1.id,
        leaveType: "CL",
        startDate: daysAheadISO(4),
        endDate: daysAheadISO(5),
        reason: "Attending JAC Board Mathematics Evaluation Workshop, Ranchi",
        substituteId: teacher2.id,
        status: "PENDING",
      },
      {
        teacherId: teacher2.id,
        leaveType: "SL",
        startDate: daysAgoISO(12),
        endDate: daysAgoISO(11),
        reason: "Medical recovery",
        status: "APPROVED",
        reviewedById: principalUser.id,
      },
    ],
  });

  const curMonth = new Date().toISOString().slice(0, 7);
  await prisma.payrollRecord.createMany({
    data: [
      {
        teacherId: teacher1.id,
        month: curMonth,
        baseSalary: 42000,
        daAllowance: 7500,
        hraAllowance: 6500,
        epfDeduction: 5040,
        esiDeduction: 0,
        professionalTax: 200,
        tdsDeduction: 1200,
        netPay: 49560,
        status: "PAID",
        paidAt: new Date(),
        notes: "Salary credited via SBI NEFT",
      },
      {
        teacherId: teacher2.id,
        month: curMonth,
        baseSalary: 46000,
        daAllowance: 8200,
        hraAllowance: 7000,
        epfDeduction: 5520,
        esiDeduction: 0,
        professionalTax: 200,
        tdsDeduction: 1800,
        netPay: 53680,
        status: "PAID",
        paidAt: new Date(),
        notes: "HOD Science allowance included",
      },
      {
        teacherId: teacher3.id,
        month: curMonth,
        baseSalary: 35000,
        daAllowance: 6200,
        hraAllowance: 5500,
        epfDeduction: 4200,
        esiDeduction: 0,
        professionalTax: 200,
        tdsDeduction: 500,
        netPay: 41800,
        status: "PENDING",
        notes: "Pending monthly NEFT batch",
      },
    ],
  });

  // 14. Homework, Certificates, Library, Holidays, Gate Pass, Expenses, Audit
  await prisma.homework.createMany({
    data: [
      {
        classroomId: class10A.id,
        subjectId: math.id,
        teacherId: teacher1.id,
        title: "NCERT Ch. 8 Trigonometry — Exercise 8.4",
        description: "Solve Questions 1 to 5 in fair notebook with identity steps.",
        dueDate: daysAheadISO(2),
      },
      {
        classroomId: class10A.id,
        subjectId: science.id,
        teacherId: teacher2.id,
        title: "Ray Diagrams for Concave & Convex Mirrors",
        description: "Draw all 6 image formation cases neatly on A4 practical sheets.",
        dueDate: daysAheadISO(3),
      },
    ],
  });

  await prisma.certificate.create({
    data: {
      certificateNo: "BON/2026-27/001",
      type: "BONAFIDE",
      studentId: student1.id,
      reason: "e-Kalyan Jharkhand Scholarship Verification",
      conduct: "Exemplary",
      feeCleared: true,
      issuedByName: "Dr. Arvind Kumar Sinha",
    },
  });

  const book1 = await prisma.libraryBook.create({
    data: {
      accessionNo: "LIB-JH-1001",
      title: "Concepts of Physics (Vol 1) — H.C. Verma",
      author: "H.C. Verma",
      category: "Science",
      isbn: "978-8177091878",
      shelf: "Rack A-2",
      totalCopies: 5,
      availableCopies: 4,
    },
  });
  await prisma.libraryBook.createMany({
    data: [
      {
        accessionNo: "LIB-JH-1002",
        title: "NCERT Mathematics Class X",
        author: "NCERT",
        category: "Mathematics",
        isbn: "978-8174506344",
        shelf: "Rack B-1",
        totalCopies: 10,
        availableCopies: 10,
      },
      {
        accessionNo: "LIB-JH-1003",
        title: "Jharkhand General Knowledge & History",
        author: "Manish Ranjan",
        category: "Reference",
        isbn: "978-9354229107",
        shelf: "Rack C-4",
        totalCopies: 4,
        availableCopies: 4,
      },
    ],
  });

  await prisma.libraryIssue.create({
    data: {
      bookId: book1.id,
      studentId: student1.id,
      issuedDate: daysAgoISO(6),
      dueDate: daysAheadISO(8),
      status: "ISSUED",
    },
  });

  // Holiday calendar for Session 2026-27 (Apr 2026 – Mar 2027). Festival dates per Jharkhand 2026 list;
  // moon-dependent dates (Eid) are estimates and should be confirmed by the school office.
  await prisma.holiday.createMany({
    data: [
      { date: "2026-08-15", title: "Independence Day", type: "NATIONAL", description: "Flag hoisting, cultural program & parade" },
      { date: "2026-08-26", title: "Eid-e-Milad", type: "STATE_HOLIDAY", description: "Subject to moon sighting" },
      { date: "2026-09-04", title: "Janmashtami", type: "STATE_HOLIDAY", description: "Festival holiday" },
      { date: "2026-09-05", title: "Teachers' Day", type: "SCHOOL_EVENT", description: "Celebration by students (school open)" },
      { date: "2026-09-22", title: "Karma Puja (Jharkhand State Holiday)", type: "STATE_HOLIDAY", description: "Tribal nature festival" },
      { date: "2026-10-02", title: "Gandhi Jayanti", type: "NATIONAL", description: "National holiday" },
      { date: "2026-10-19", title: "Durga Puja — Maha Ashtami", type: "STATE_HOLIDAY", description: "Durga Puja vacation" },
      { date: "2026-10-20", title: "Durga Puja — Maha Navami", type: "STATE_HOLIDAY", description: "Durga Puja vacation" },
      { date: "2026-10-21", title: "Vijaya Dashami (Dussehra)", type: "STATE_HOLIDAY", description: "Durga Puja vacation" },
      { date: "2026-11-08", title: "Diwali (Deepavali)", type: "STATE_HOLIDAY", description: "Festival of lights" },
      { date: "2026-11-14", title: "Children's Day", type: "SCHOOL_EVENT", description: "Celebration (school open)" },
      { date: "2026-11-15", title: "Birsa Munda Jayanti / Jharkhand Foundation Day", type: "STATE_HOLIDAY", description: "State Foundation Day celebrations" },
      { date: "2026-11-16", title: "Chhath Puja (Morning Arghya)", type: "STATE_HOLIDAY", description: "Regional festival holiday" },
      { date: "2026-11-24", title: "Guru Nanak Jayanti", type: "STATE_HOLIDAY", description: "Festival holiday" },
      { date: "2026-12-25", title: "Christmas", type: "NATIONAL", description: "Winter break begins" },
      { date: "2027-01-26", title: "Republic Day", type: "NATIONAL", description: "Flag hoisting at 8:00 AM" },
      { date: "2027-03-10", title: "Eid-ul-Fitr", type: "STATE_HOLIDAY", description: "Subject to moon sighting" },
      { date: "2027-03-22", title: "Holi", type: "STATE_HOLIDAY", description: "Festival of colours" },
    ],
  });

  await prisma.gatePass.create({
    data: {
      passNo: "GP-2026-001",
      passType: "VISITOR",
      visitorName: "Shri Harish Munda",
      visitorPhone: "+91 98355-11001",
      purpose: "Admission Enquiry & Campus Tour for Class X",
      approvedBy: "Dr. Arvind Kumar Sinha",
      inTime: "10:15 AM",
      outTime: "10:55 AM",
    },
  });

  await prisma.expenseRecord.createMany({
    data: [
      {
        title: "JBVNL Electricity Bill — November 2026",
        category: "UTILITIES",
        amount: 14800,
        paidTo: "Jharkhand Bijli Vitran Nigam Ltd.",
        method: "BANK_TRANSFER",
        expenseDate: daysAgoISO(5),
      },
      {
        title: "School Bus Diesel Refill (BUS-R1 & BUS-R2)",
        category: "TRANSPORT_FUEL",
        amount: 18500,
        paidTo: "Kanke Road IndianOil Station",
        method: "UPI",
        expenseDate: daysAgoISO(2),
      },
    ],
  });

  await prisma.announcement.createMany({
    data: [
      {
        title: "JAC / CBSE Half-Yearly Examination Results Published",
        body: "Half-Yearly marksheets and 1st/2nd/3rd Division summaries are live in the Exams & Report Cards portal. Parents can download and print official report cards.",
        audience: "ALL",
        priority: "IMPORTANT",
        authorId: principalUser.id,
      },
      {
        title: "e-Kalyan Jharkhand Scholarship Document Verification",
        body: "Eligible SC/ST/BC-I/BC-II students should collect their Bonafide Certificate from the Certificates section and submit Aadhaar & Income certificates by Friday.",
        audience: "STUDENTS",
        priority: "URGENT",
        authorId: principalUser.id,
      },
      {
        title: "Parent-Teacher Meeting (PTM) — This Saturday",
        body: "PTM will be held from 9:00 AM to 1:00 PM at Dilip Central Academy, Mandu (Ramgarh). Please clear pending fee dues before collecting hardcopy marksheets.",
        audience: "PARENTS",
        priority: "IMPORTANT",
        authorId: principalUser.id,
      },
      {
        title: "Morning Assembly & Attendance Cutoff Reminder",
        body: "Faculty must update daily attendance by 9:30 AM so automatic SMS/WhatsApp alerts can be triggered for absent students.",
        audience: "TEACHERS",
        priority: "NORMAL",
        authorId: principalUser.id,
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      actorId: adminUser.id,
      actorName: adminUser.name,
      actorRole: adminUser.role,
      action: "SYSTEM_SEED",
      entity: "SchoolConfig",
      entityId: "default",
      details: "Initialized Dilip Central Academy (Mandu, Ramgarh, Jharkhand) ERP with 700 students (Nursery to Class X).",
    },
  });

  // 15. Bulk 700-Student Cohort (Nursery to Class X) for Dilip Central Academy
  const bulkGrades: Array<{
    gradeLevel: string;
    codePrefix: string;
    tuitionFee: number;
    birthYear: number;
    sections: Array<{ sec: string; targetCount: number; room: string }>;
  }> = [
    { gradeLevel: "Nursery", codePrefix: "NUR", tuitionFee: 950, birthYear: 2022, sections: [{ sec: "A", targetCount: 27, room: "Room G-01" }, { sec: "B", targetCount: 27, room: "Room G-02" }] },
    { gradeLevel: "LKG", codePrefix: "LKG", tuitionFee: 950, birthYear: 2021, sections: [{ sec: "A", targetCount: 27, room: "Room G-03" }, { sec: "B", targetCount: 27, room: "Room G-04" }] },
    { gradeLevel: "UKG", codePrefix: "UKG", tuitionFee: 1000, birthYear: 2020, sections: [{ sec: "A", targetCount: 27, room: "Room G-05" }, { sec: "B", targetCount: 27, room: "Room G-06" }] },
    { gradeLevel: "Class I", codePrefix: "1", tuitionFee: 1150, birthYear: 2019, sections: [{ sec: "A", targetCount: 27, room: "Room 101" }, { sec: "B", targetCount: 27, room: "Room 102" }] },
    { gradeLevel: "Class II", codePrefix: "2", tuitionFee: 1150, birthYear: 2018, sections: [{ sec: "A", targetCount: 27, room: "Room 103" }, { sec: "B", targetCount: 27, room: "Room 105" }] },
    { gradeLevel: "Class III", codePrefix: "3", tuitionFee: 1200, birthYear: 2017, sections: [{ sec: "A", targetCount: 27, room: "Room 106" }, { sec: "B", targetCount: 27, room: "Room 107" }] },
    { gradeLevel: "Class IV", codePrefix: "4", tuitionFee: 1200, birthYear: 2016, sections: [{ sec: "A", targetCount: 27, room: "Room 108" }, { sec: "B", targetCount: 27, room: "Room 109" }] },
    { gradeLevel: "Class V", codePrefix: "5", tuitionFee: 1250, birthYear: 2015, sections: [{ sec: "A", targetCount: 27, room: "Room 110" }, { sec: "B", targetCount: 27, room: "Room 111" }] },
    { gradeLevel: "Class VI", codePrefix: "6", tuitionFee: 1350, birthYear: 2014, sections: [{ sec: "A", targetCount: 27, room: "Room 202" }, { sec: "B", targetCount: 27, room: "Room 203" }] },
    { gradeLevel: "Class VII", codePrefix: "7", tuitionFee: 1350, birthYear: 2013, sections: [{ sec: "A", targetCount: 27, room: "Room 204" }, { sec: "B", targetCount: 27, room: "Room 205" }] },
    { gradeLevel: "Class VIII", codePrefix: "8", tuitionFee: 1400, birthYear: 2012, sections: [{ sec: "A", targetCount: 27, room: "Room 206" }, { sec: "B", targetCount: 27, room: "Room 207" }] },
    { gradeLevel: "Class IX", codePrefix: "9", tuitionFee: 1500, birthYear: 2011, sections: [{ sec: "A", targetCount: 26, room: "Room 104" }, { sec: "B", targetCount: 26, room: "Room 208" }] },
    { gradeLevel: "Class X", codePrefix: "10", tuitionFee: 1500, birthYear: 2010, sections: [{ sec: "A", targetCount: 24, room: "Room 201" }, { sec: "B", targetCount: 26, room: "Room 209" }] },
  ];

  // Additional Fee Structures for Primary & Pre-Primary
  await prisma.feeStructure.createMany({
    data: [
      { title: "Pre-Primary Monthly Tuition Fee (Nursery - UKG)", gradeLevel: "Nursery", category: "TUITION", amount: 950, frequency: "MONTHLY", includeTransport: true, dueDay: 10 },
      { title: "Primary Monthly Tuition Fee (Class I - V)", gradeLevel: "Class I", category: "TUITION", amount: 1200, frequency: "MONTHLY", includeTransport: true, dueDay: 10 },
      { title: "Middle School Monthly Tuition Fee (Class VI - VIII)", gradeLevel: "Class VI", category: "TUITION", amount: 1350, frequency: "MONTHLY", includeTransport: true, dueDay: 10 },
      // one monthly structure per grade, so automatic monthly invoicing covers every class
      ...["LKG", "UKG"].map((g) => ({ title: `${g} Monthly Tuition Fee`, gradeLevel: g, category: "TUITION", amount: 950, frequency: "MONTHLY", includeTransport: true, dueDay: 10 })),
      ...["Class II", "Class III", "Class IV", "Class V"].map((g) => ({ title: `${g} Monthly Tuition Fee`, gradeLevel: g, category: "TUITION", amount: 1200, frequency: "MONTHLY", includeTransport: true, dueDay: 10 })),
      ...["Class VII", "Class VIII"].map((g) => ({ title: `${g} Monthly Tuition Fee`, gradeLevel: g, category: "TUITION", amount: 1350, frequency: "MONTHLY", includeTransport: true, dueDay: 10 })),
      { title: "Composite Annual Development & Session Fee (2026-27)", gradeLevel: "All", category: "ANNUAL", amount: 3500, frequency: "ANNUAL", includeTransport: false, dueDay: 15 },
      { title: "Annual Examination & Progress Card Fee (JAC/CBSE)", gradeLevel: "All", category: "EXAM", amount: 800, frequency: "ANNUAL", includeTransport: false, dueDay: 15 },
      { title: "Smart Class, Computer & Science Lab Annual Fee", gradeLevel: "Class VI", category: "LAB", amount: 600, frequency: "ANNUAL", includeTransport: false, dueDay: 15 },
      { title: "School ID Card, Almanac & Diary Charges", gradeLevel: "All", category: "OTHER", amount: 250, frequency: "ONE_TIME", includeTransport: false, dueDay: 15 },
    ],
  });

  const teacherCycle = [teacher1.id, teacher2.id, teacher3.id];
  const firstNamesM = ["Aarav", "Vivaan", "Aditya", "Rohan", "Pranav", "Ayush", "Kunal", "Harsh", "Subham", "Nikhil", "Ankit", "Gaurav", "Piyush", "Deepak", "Suraj", "Amit", "Manish", "Rahul", "Satyam", "Om"];
  const firstNamesF = ["Ananya", "Priya", "Sneha", "Riya", "Nidhi", "Kajal", "Puja", "Shruti", "Neha", "Swati", "Muskan", "Khushi", "Aarti", "Sandhya", "Divya", "Komal", "Payal", "Roshni", "Soni", "Simran"];
  const lastNames = ["Mahato", "Oraon", "Munda", "Singh", "Verma", "Sahu", "Prasad", "Kujur", "Tigga", "Barnwal", "Gupta", "Yadav", "Ekka", "Sharma", "Tudu", "Bedia", "Karmakar", "Mandal", "Pathak", "Tiwari"];
  const localities = ["Mandu Bazar", "Kuju More", "Ara Colliery", "Pundi Colony", "Ghatotand", "Charhi Chowk", "Topa Colliery", "Naisarai, Ramgarh"];
  const categories = ["GENERAL", "OBC", "BC-I", "BC-II", "SC", "ST"];
  const bloodGroups = ["O+", "A+", "B+", "AB+", "O-", "B-"];

  const sectionTargets: Array<{
    classroomId: string;
    gradeLevel: string;
    codePrefix: string;
    sec: string;
    tuitionFee: number;
    birthYear: number;
    count: number;
    startRoll: number;
  }> = [];

  let tcIdx = 0;
  for (const g of bulkGrades) {
    for (const s of g.sections) {
      if (g.gradeLevel === "Class IX" && s.sec === "A") {
        sectionTargets.push({
          classroomId: class9A.id,
          gradeLevel: g.gradeLevel,
          codePrefix: g.codePrefix,
          sec: s.sec,
          tuitionFee: g.tuitionFee,
          birthYear: g.birthYear,
          count: s.targetCount,
          startRoll: 2,
        });
        continue;
      }
      if (g.gradeLevel === "Class X" && s.sec === "A") {
        sectionTargets.push({
          classroomId: class10A.id,
          gradeLevel: g.gradeLevel,
          codePrefix: g.codePrefix,
          sec: s.sec,
          tuitionFee: g.tuitionFee,
          birthYear: g.birthYear,
          count: s.targetCount,
          startRoll: 4,
        });
        continue;
      }
      const cls = await prisma.classroom.create({
        data: {
          name: `${g.gradeLevel} - ${s.sec}`,
          gradeLevel: g.gradeLevel,
          section: s.sec,
          stream: g.gradeLevel === "Class IX" || g.gradeLevel === "Class X" ? "General (JAC/CBSE)" : "General",
          academicYear: "2026-27",
          capacity: 40,
          roomNumber: s.room,
          classTeacherId: teacherCycle[tcIdx % teacherCycle.length],
        },
      });
      tcIdx++;
      sectionTargets.push({
        classroomId: cls.id,
        gradeLevel: g.gradeLevel,
        codePrefix: g.codePrefix,
        sec: s.sec,
        tuitionFee: g.tuitionFee,
        birthYear: g.birthYear,
        count: s.targetCount,
        startRoll: 1,
      });
    }
  }

  interface BulkStudentSpec {
    email: string;
    name: string;
    phone: string;
    admissionNo: string;
    rollNumber: string;
    dateOfBirth: string;
    gender: string;
    address: string;
    bloodGroup: string;
    fatherName: string;
    motherName: string;
    guardianPhone: string;
    udisePen: string;
    apaarId: string;
    category: string;
    rteQuota: boolean;
    siblingDiscount: number;
    classroomId: string;
    transportRouteId: string | null;
    tuitionFee: number;
    routeMonthlyFee: number;
    routeCode: string | null;
    gradeLevel: string;
  }

  const bulkSpecs: BulkStudentSpec[] = [];
  let admCounter = 6;

  for (const st of sectionTargets) {
    for (let i = 0; i < st.count; i++) {
      const n = admCounter++;
      const isFemale = n % 2 === 0;
      // k = per-gender counter; (first name, surname) pairs stay unique for 400 students per gender
      const k = Math.floor(n / 2);
      const fnRaw = isFemale
        ? firstNamesF[k % firstNamesF.length]
        : firstNamesM[k % firstNamesM.length];
      const fnBase = fnRaw.charAt(0).toUpperCase() + fnRaw.slice(1);
      const fn = isFemale && k % 4 === 0 ? `${fnBase} Kumari` : fnBase;
      const ln = lastNames[(k + Math.floor(k / firstNamesM.length)) % lastNames.length];
      void i;
      const fFirst = firstNamesM[(n * 5 + 3) % firstNamesM.length];
      const mFirst = firstNamesF[(n * 7 + 1) % firstNamesF.length];
      const fatherName = `${fFirst.charAt(0).toUpperCase() + fFirst.slice(1)} ${ln}`;
      const motherName = `${mFirst.charAt(0).toUpperCase() + mFirst.slice(1)} ${ln}`;
      const admNo = `DCA-2026-${String(n).padStart(3, "0")}`;
      const roll = `${st.codePrefix}${st.sec}-${String(st.startRoll + i).padStart(2, "0")}`;
      const loc = localities[n % localities.length];
      const phone = `+91 9431${String(100000 + ((n * 7919) % 899999))}`;
      const mm = String(((n % 12) + 1)).padStart(2, "0");
      const dd = String(((n % 26) + 1)).padStart(2, "0");
      const routeChoice = n % 5 === 0 ? route1 : n % 7 === 0 ? route2 : null;
      const rteQuota = n % 14 === 0;
      const siblingDiscount = !rteQuota && n % 11 === 0 ? 10 : 0;

      bulkSpecs.push({
        email: `student.${String(n).padStart(3, "0")}@dca-mandu.edu.in`,
        name: `${fn} ${ln}`,
        phone,
        admissionNo: admNo,
        rollNumber: roll,
        dateOfBirth: `${st.birthYear}-${mm}-${dd}`,
        gender: isFemale ? "Female" : "Male",
        address: `${loc}, Mandu, Ramgarh, Jharkhand - 825316`,
        bloodGroup: bloodGroups[n % bloodGroups.length],
        fatherName,
        motherName,
        guardianPhone: phone,
        udisePen: `20241204507${String(n).padStart(3, "0")}`,
        apaarId: `914-882-331-${String(n).padStart(3, "0")}`,
        category: categories[n % categories.length],
        rteQuota,
        siblingDiscount,
        classroomId: st.classroomId,
        transportRouteId: routeChoice?.id ?? null,
        tuitionFee: st.tuitionFee,
        routeMonthlyFee: routeChoice?.monthlyFee ?? 0,
        routeCode: routeChoice?.routeCode ?? null,
        gradeLevel: st.gradeLevel,
      });
    }
  }

  for (let i = 0; i < bulkSpecs.length; i += 100) {
    const chunk = bulkSpecs.slice(i, i + 100);
    await prisma.user.createMany({
      data: chunk.map((c) => ({
        email: c.email,
        passwordHash,
        name: c.name,
        role: "STUDENT",
        phone: c.phone,
      })),
    });
  }

  const createdBulkUsers = await prisma.user.findMany({
    where: { email: { endsWith: "@dca-mandu.edu.in" } },
    select: { id: true, email: true },
  });
  const userIdByEmail = new Map(createdBulkUsers.map((u) => [u.email, u.id]));

  for (let i = 0; i < bulkSpecs.length; i += 100) {
    const chunk = bulkSpecs.slice(i, i + 100);
    await prisma.studentProfile.createMany({
      data: chunk.map((c) => ({
        userId: userIdByEmail.get(c.email)!,
        admissionNo: c.admissionNo,
        rollNumber: c.rollNumber,
        dateOfBirth: c.dateOfBirth,
        gender: c.gender,
        address: c.address,
        bloodGroup: c.bloodGroup,
        fatherName: c.fatherName,
        motherName: c.motherName,
        guardianName: c.fatherName,
        guardianPhone: c.guardianPhone,
        udisePen: c.udisePen,
        apaarId: c.apaarId,
        category: c.category,
        rteQuota: c.rteQuota,
        siblingDiscount: c.siblingDiscount,
        classroomId: c.classroomId,
        transportRouteId: c.transportRouteId,
        enrollmentStatus: "ACTIVE",
      })),
    });
  }

  const createdBulkProfiles = await prisma.studentProfile.findMany({
    where: { admissionNo: { startsWith: "DCA-2026-" } },
    select: { id: true, admissionNo: true },
  });
  const profileIdByAdm = new Map(createdBulkProfiles.map((s) => [s.admissionNo, s.id]));

  const invPayRows: Array<{
    invoiceNo: string;
    studentId: string;
    title: string;
    amount: number;
    discount: number;
    paidAmount: number;
    dueDate: string;
    status: string;
    tuitionFee: number;
    routeMonthlyFee: number;
    routeCode: string | null;
    gradeLevel: string;
    receiptNo: string | null;
    method: string;
  }> = [];

  bulkSpecs.forEach((c, idx) => {
    const studentId = profileIdByAdm.get(c.admissionNo);
    if (!studentId) return;
    const gross = c.tuitionFee + c.routeMonthlyFee;
    const discount = c.rteQuota ? gross : Math.round((gross * c.siblingDiscount) / 100);
    const net = Math.max(0, gross - discount);
    const isPaid = c.rteQuota || idx % 4 !== 0;
    const isOverdue = !isPaid && idx % 8 === 0;
    invPayRows.push({
      invoiceNo: `INV-2026-${String(2001 + idx)}`,
      studentId,
      title: `Dec 2026 Tuition${c.routeCode ? ` + Bus (${c.routeCode})` : ""}`,
      amount: gross,
      discount,
      paidAmount: isPaid && !c.rteQuota ? net : 0,
      dueDate: isOverdue ? daysAgoISO(3) : daysAheadISO(8),
      status: c.rteQuota ? "WAIVED" : isPaid ? "PAID" : isOverdue ? "OVERDUE" : "UNPAID",
      tuitionFee: c.tuitionFee,
      routeMonthlyFee: c.routeMonthlyFee,
      routeCode: c.routeCode,
      gradeLevel: c.gradeLevel,
      receiptNo: isPaid && !c.rteQuota ? `RCPT-2026-${String(2001 + idx)}` : null,
      method: idx % 3 === 0 ? "CASH" : "UPI",
    });
  });

  for (let i = 0; i < invPayRows.length; i += 100) {
    const chunk = invPayRows.slice(i, i + 100);
    await prisma.invoice.createMany({
      data: chunk.map((r) => ({
        invoiceNo: r.invoiceNo,
        studentId: r.studentId,
        title: r.title,
        category: "TUITION",
        billingMonth: "2026-12",
        amount: r.amount,
        discount: r.discount,
        lateFine: 0,
        paidAmount: r.paidAmount,
        dueDate: r.dueDate,
        status: r.status,
      })),
    });
  }

  const bulkInvoices = await prisma.invoice.findMany({
    where: { invoiceNo: { startsWith: "INV-2026-2" } },
    select: { id: true, invoiceNo: true },
  });
  const invIdByNo = new Map(bulkInvoices.map((iv) => [iv.invoiceNo, iv.id]));

  const itemCreates: Array<{ invoiceId: string; head: string; category: string; amount: number }> = [];
  const payCreates: Array<{ receiptNo: string; invoiceId: string; amount: number; method: string; reference: string; recordedById: string; paidAt: Date }> = [];
  let payIdx = 0;

  for (const r of invPayRows) {
    const invoiceId = invIdByNo.get(r.invoiceNo);
    if (!invoiceId) continue;
    itemCreates.push({
      invoiceId,
      head: `${r.gradeLevel} Monthly Tuition Fee`,
      category: "TUITION",
      amount: r.tuitionFee,
    });
    if (r.routeCode && r.routeMonthlyFee > 0) {
      itemCreates.push({
        invoiceId,
        head: `Transport Fee — ${r.routeCode}`,
        category: "TRANSPORT",
        amount: r.routeMonthlyFee,
      });
    }
    if (r.receiptNo && r.paidAmount > 0) {
      payCreates.push({
        receiptNo: r.receiptNo,
        invoiceId,
        amount: r.paidAmount,
        method: r.method,
        reference: r.method === "UPI" ? `UTR-${r.receiptNo}` : "Cash Counter",
        recordedById: adminUser.id,
        // Spread demo payments over the last 1–9 days so "Today Counter" shows realistic figures
        paidAt: new Date(Date.now() - (1 + (payIdx++ % 9)) * 24 * 3600 * 1000),
      });
    }
  }

  for (let i = 0; i < itemCreates.length; i += 100) {
    await prisma.invoiceItem.createMany({ data: itemCreates.slice(i, i + 100) });
  }
  for (let i = 0; i < payCreates.length; i += 100) {
    await prisma.payment.createMany({ data: payCreates.slice(i, i + 100) });
  }

  // 16. Enrich All Remaining Modules (Faculty, Bus Routes, Admissions, Exams, Attendance, Library, Certificates, Gate Passes, Expenses)
  const extraFacultySpecs = [
    { name: "Kavita Kumari Verma", email: "kavita.verma@dca-mandu.edu.in", emp: "EMP-JH-104", dept: "Pre-Primary", desig: "PRT Nursery/KG", qual: "B.A., NTT", base: 24000 },
    { name: "Sunil Kumar Sahu", email: "sunil.sahu@dca-mandu.edu.in", emp: "EMP-JH-105", dept: "Primary Wing", desig: "PRT Mathematics", qual: "B.Sc., D.El.Ed.", base: 28000 },
    { name: "Pratibha Rani Tirkey", email: "pratibha.tirkey@dca-mandu.edu.in", emp: "EMP-JH-106", dept: "Primary Wing", desig: "PRT English", qual: "M.A. English, B.Ed.", base: 29500 },
    { name: "Dinesh Chandra Mahto", email: "dinesh.mahto@dca-mandu.edu.in", emp: "EMP-JH-107", dept: "Science", desig: "TGT Science", qual: "M.Sc. Chem, B.Ed.", base: 34000 },
    { name: "Ritu Kumari Barnwal", email: "ritu.barnwal@dca-mandu.edu.in", emp: "EMP-JH-108", dept: "Mathematics & CS", desig: "TGT Mathematics", qual: "B.Sc., B.Ed.", base: 33500 },
    { name: "Vikash Kumar Yadav", email: "vikash.yadav@dca-mandu.edu.in", emp: "EMP-JH-109", dept: "Humanities", desig: "TGT Social Studies", qual: "M.A. History, B.Ed.", base: 32500 },
    { name: "Anjali Priya Kujur", email: "anjali.kujur@dca-mandu.edu.in", emp: "EMP-JH-110", dept: "Languages", desig: "TGT Hindi & Sanskrit", qual: "M.A. Hindi, B.Ed.", base: 33000 },
    { name: "Sandeep Kumar Prasad", email: "sandeep.prasad@dca-mandu.edu.in", emp: "EMP-JH-111", dept: "Computer Science", desig: "TGT Computer Lab", qual: "MCA, B.Ed.", base: 36000 },
    { name: "Neha Barnwal", email: "neha.barnwal@dca-mandu.edu.in", emp: "EMP-JH-112", dept: "Pre-Primary", desig: "PRT Mother Teacher", qual: "B.A., NTT", base: 24500 },
    { name: "Arjun Singh Munda", email: "arjun.munda@dca-mandu.edu.in", emp: "EMP-JH-113", dept: "Sports & PET", desig: "Physical Education Teacher", qual: "B.P.Ed.", base: 30000 },
    { name: "Deepika Lakra", email: "deepika.lakra@dca-mandu.edu.in", emp: "EMP-JH-114", dept: "Science", desig: "PGT Biology", qual: "M.Sc. Botany, B.Ed.", base: 41000 },
    { name: "Manish Kumar Tiwari", email: "manish.tiwari@dca-mandu.edu.in", emp: "EMP-JH-115", dept: "English", desig: "PGT English", qual: "M.A. English, B.Ed.", base: 40000 },
  ];

  const extraTeacherIds: string[] = [];
  for (let idx = 0; idx < extraFacultySpecs.length; idx++) {
    const f = extraFacultySpecs[idx];
    const u = await prisma.user.create({
      data: {
        email: f.email,
        passwordHash,
        name: f.name,
        role: "TEACHER",
        phone: `+91 98351-30${String(idx + 1).padStart(3, "0")}`,
      },
    });
    const tp = await prisma.teacherProfile.create({
      data: {
        userId: u.id,
        employeeId: f.emp,
        department: f.dept,
        designation: f.desig,
        qualification: f.qual,
        baseSalary: f.base,
        daAllowance: Math.round(f.base * 0.17),
        hraAllowance: Math.round(f.base * 0.15),
        bankAccount: `SBI-****-${5100 + idx}`,
        ifscCode: "SBIN0000167",
        panNumber: `DCAJH${1100 + idx}K`,
        status: "ACTIVE",
      },
    });
    extraTeacherIds.push(tp.id);
    const epf = Math.round(f.base * 0.12);
    const pt = 200;
    const tds = f.base >= 40000 ? 1000 : f.base >= 33000 ? 400 : 0;
    await prisma.payrollRecord.create({
      data: {
        teacherId: tp.id,
        month: curMonth,
        baseSalary: f.base,
        daAllowance: Math.round(f.base * 0.17),
        hraAllowance: Math.round(f.base * 0.15),
        epfDeduction: epf,
        professionalTax: pt,
        tdsDeduction: tds,
        netPay: f.base + Math.round(f.base * 0.17) + Math.round(f.base * 0.15) - epf - pt - tds,
        status: idx < 8 ? "PAID" : "PENDING",
        paidAt: idx < 8 ? new Date() : null,
        notes: `Monthly payroll (${curMonth})`,
      },
    });
  }

  await prisma.staffLeave.createMany({
    data: [
      {
        teacherId: extraTeacherIds[0],
        leaveType: "CL",
        startDate: daysAheadISO(2),
        endDate: daysAheadISO(3),
        reason: "Personal family ceremony at Ramgarh",
        substituteId: extraTeacherIds[8],
        status: "PENDING",
      },
      {
        teacherId: extraTeacherIds[3],
        leaveType: "EL",
        startDate: daysAgoISO(18),
        endDate: daysAgoISO(16),
        reason: "Attended JAC Science Exhibition training",
        status: "APPROVED",
        reviewedById: principalUser.id,
      },
      {
        teacherId: extraTeacherIds[5],
        leaveType: "SL",
        startDate: daysAgoISO(9),
        endDate: daysAgoISO(9),
        reason: "Dental checkup",
        status: "APPROVED",
        reviewedById: principalUser.id,
      },
    ],
  });

  // Update Bus R1/R2 capacity realistically and add BUS-R3 & BUS-R4
  // BUS-R1 runs two trips (morning shifts), so route capacity covers its ~141 tagged riders
  await prisma.transportRoute.update({ where: { id: route1.id }, data: { capacity: 150 } });
  await prisma.transportRoute.update({ where: { id: route2.id }, data: { capacity: 100 } });
  const route3 = await prisma.transportRoute.create({
    data: {
      routeCode: "BUS-R3",
      routeName: "Mandu - West Bokaro - Chainpur",
      vehicleNumber: "JH-24-ER-9014",
      driverName: "Rameshwar Mahto",
      driverPhone: "+91 91234-55003",
      stops: "Mandu Block, Chainpur, West Bokaro Colony, Duni",
      monthlyFee: 1350,
      capacity: 60,
    },
  });
  const route4 = await prisma.transportRoute.create({
    data: {
      routeCode: "BUS-R4",
      routeName: "Mandu - Naisarai - Ramgarh Cantt",
      vehicleNumber: "JH-24-ER-9108",
      driverName: "Santosh Bedia",
      driverPhone: "+91 91234-55004",
      stops: "Kuju Gate, Naisarai, Subhash Chowk, Ramgarh Cantt",
      monthlyFee: 1500,
      capacity: 60,
    },
  });

  const busMoveStudents = bulkSpecs.filter((b) => !b.transportRouteId).slice(0, 70);
  for (let i = 0; i < busMoveStudents.length; i++) {
    const pid = profileIdByAdm.get(busMoveStudents[i].admissionNo);
    if (!pid) continue;
    await prisma.studentProfile.update({
      where: { id: pid },
      data: { transportRouteId: i % 2 === 0 ? route3.id : route4.id },
    });
  }

  // Enrich Admissions Pipeline (10 additional realistic applications)
  await prisma.admissionApplication.createMany({
    data: [
      { applicantName: "Aarohi Kumari Sahu", email: "aarohi.sahu@example.in", phone: "+91 94312-40101", dateOfBirth: "2022-03-11", gender: "Female", applyingGrade: "Nursery", fatherName: "Vikram Sahu", motherName: "Puja Sahu", guardianName: "Vikram Sahu", guardianPhone: "+91 94312-40101", category: "OBC", status: "PENDING", notes: "Walk-in inquiry from Mandu Bazar" },
      { applicantName: "Devansh Pratap Singh", email: "devansh.singh@example.in", phone: "+91 94312-40102", dateOfBirth: "2021-05-19", gender: "Male", applyingGrade: "LKG", fatherName: "Rakesh Singh", motherName: "Sunita Singh", guardianName: "Rakesh Singh", guardianPhone: "+91 94312-40102", category: "GENERAL", entranceScore: 88, status: "TEST_SCHEDULED", notes: "Interaction scheduled Saturday 10 AM" },
      { applicantName: "Saniya Parveen", email: "saniya.p@example.in", phone: "+91 94312-40103", dateOfBirth: "2019-08-04", gender: "Female", applyingGrade: "Class I", fatherName: "Imran Ansari", motherName: "Shabnam Khatoon", guardianName: "Imran Ansari", guardianPhone: "+91 94312-40103", category: "BC-I", previousSchool: "Little Flower KG, Kuju", entranceScore: 92, status: "APPROVED", reviewedAt: new Date() },
      { applicantName: "Rudra Narayan Tiwari", email: "rudra.tiwari@example.in", phone: "+91 94312-40104", dateOfBirth: "2017-01-24", gender: "Male", applyingGrade: "Class III", fatherName: "Sanjeev Tiwari", motherName: "Meena Tiwari", guardianName: "Sanjeev Tiwari", guardianPhone: "+91 94312-40104", category: "GENERAL", previousSchool: "Saraswati Shishu Mandir, Ramgarh", entranceScore: 79, status: "TEST_SCHEDULED" },
      { applicantName: "Anushka Oraon", email: "anushka.o@example.in", phone: "+91 94312-40105", dateOfBirth: "2015-11-12", gender: "Female", applyingGrade: "Class V", fatherName: "Birsa Oraon", motherName: "Sushila Oraon", guardianName: "Birsa Oraon", guardianPhone: "+91 94312-40105", category: "ST", previousSchool: "Govt Middle School, Charhi", status: "PENDING" },
      { applicantName: "Keshav Kumar Gupta", email: "keshav.gupta@example.in", phone: "+91 94312-40106", dateOfBirth: "2013-07-02", gender: "Male", applyingGrade: "Class VII", fatherName: "Pawan Gupta", motherName: "Rekha Gupta", guardianName: "Pawan Gupta", guardianPhone: "+91 94312-40106", category: "OBC", previousSchool: "DAV Barkakana", entranceScore: 86, status: "APPROVED", reviewedAt: new Date() },
      { applicantName: "Nandini Kumari Mahato", email: "nandini.mahato@example.in", phone: "+91 94312-40107", dateOfBirth: "2012-04-30", gender: "Female", applyingGrade: "Class VIII", fatherName: "Suresh Mahato", motherName: "Geeta Devi", guardianName: "Suresh Mahato", guardianPhone: "+91 94312-40107", category: "BC-II", entranceScore: 54, status: "REJECTED", reviewedAt: new Date(), notes: "Did not meet minimum entrance cutoff" },
      { applicantName: "Aryan Kumar Bedia", email: "aryan.bedia@example.in", phone: "+91 94312-40108", dateOfBirth: "2011-09-14", gender: "Male", applyingGrade: "Class IX", fatherName: "Jagdish Bedia", motherName: "Kamla Bedia", guardianName: "Jagdish Bedia", guardianPhone: "+91 94312-40108", category: "SC", previousSchool: "Ghatotand High School", status: "PENDING" },
    ],
  });

  // Grade all remaining Class X-A students + publish & grade Class IX-A Half-Yearly exams
  const allClass10AStudents = await prisma.studentProfile.findMany({
    where: { classroomId: class10A.id, enrollmentStatus: "ACTIVE" },
    select: { id: true },
  });
  const class10ExtraGrades: Array<{ examId: string; studentId: string; marksObtained: number; letterGrade: string; division: string; remarks: string; gradedById: string }> = [];
  const seededXStudentIds = new Set([student1.id, student3.id, student4.id]);

  allClass10AStudents.forEach((st, idx) => {
    const scoreM = 48 + ((idx * 17) % 50);
    const scoreS = 44 + ((idx * 13) % 52);
    const scoreH = 52 + ((idx * 11) % 44);
    const toG = (m: number) => (m >= 91 ? "A1" : m >= 81 ? "A2" : m >= 71 ? "B1" : m >= 61 ? "B2" : m >= 51 ? "C1" : "C2");
    const toD = (m: number) => (m >= 60 ? "1st Div" : m >= 45 ? "2nd Div" : "3rd Div");

    if (!seededXStudentIds.has(st.id)) {
      class10ExtraGrades.push(
        { examId: exMath.id, studentId: st.id, marksObtained: scoreM, letterGrade: toG(scoreM), division: toD(scoreM), remarks: scoreM >= 75 ? "Commendable performance" : "Good effort", gradedById: t1User.id },
        { examId: exSci.id, studentId: st.id, marksObtained: scoreS, letterGrade: toG(scoreS), division: toD(scoreS), remarks: scoreS >= 75 ? "Strong practical concepts" : "Keep practicing numericals", gradedById: t2User.id },
        { examId: exHindi.id, studentId: st.id, marksObtained: scoreH, letterGrade: toG(scoreH), division: toD(scoreH), remarks: "Neat handwriting & comprehension", gradedById: t3User.id }
      );
    } else if (st.id === student4.id) {
      class10ExtraGrades.push(
        { examId: exSci.id, studentId: st.id, marksObtained: 79, letterGrade: "B1", division: "1st Div", remarks: "Consistent improvement", gradedById: t2User.id },
        { examId: exHindi.id, studentId: st.id, marksObtained: 83, letterGrade: "A2", division: "1st Div", remarks: "Excellent essay writing", gradedById: t3User.id }
      );
    }
  });
  await prisma.grade.createMany({ data: class10ExtraGrades });

  const ex9Math = await prisma.exam.create({
    data: { title: "Half-Yearly Examination 2026-27", term: "Half-Yearly", boardPattern: "JAC", classroomId: class9A.id, subjectId: math.id, examDate: daysAgoISO(9), maxMarks: 100, passingMarks: 33, status: "PUBLISHED" },
  });
  const ex9Sci = await prisma.exam.create({
    data: { title: "Half-Yearly Examination 2026-27", term: "Half-Yearly", boardPattern: "JAC", classroomId: class9A.id, subjectId: science.id, examDate: daysAgoISO(7), maxMarks: 100, passingMarks: 33, status: "PUBLISHED" },
  });
  const class9AStudents = await prisma.studentProfile.findMany({ where: { classroomId: class9A.id, enrollmentStatus: "ACTIVE" }, select: { id: true } });
  const class9Grades = class9AStudents.flatMap((st, idx) => {
    const m1 = 50 + ((idx * 19) % 48);
    const m2 = 46 + ((idx * 15) % 50);
    const toG = (m: number) => (m >= 91 ? "A1" : m >= 81 ? "A2" : m >= 71 ? "B1" : m >= 61 ? "B2" : m >= 51 ? "C1" : "C2");
    const toD = (m: number) => (m >= 60 ? "1st Div" : m >= 45 ? "2nd Div" : "3rd Div");
    return [
      { examId: ex9Math.id, studentId: st.id, marksObtained: m1, letterGrade: toG(m1), division: toD(m1), remarks: "Good analytical approach", gradedById: t1User.id },
      { examId: ex9Sci.id, studentId: st.id, marksObtained: m2, letterGrade: toG(m2), division: toD(m2), remarks: "Good lab work", gradedById: t2User.id },
    ];
  });
  await prisma.grade.createMany({ data: class9Grades });

  // Broader Today Attendance across 5 sample classes (~135 records) so KPI is rich
  const sampleAttClasses = sectionTargets.slice(0, 4).map((s) => s.classroomId);
  const sampleAttStudents = await prisma.studentProfile.findMany({
    where: { classroomId: { in: sampleAttClasses }, enrollmentStatus: "ACTIVE" },
    select: { id: true, classroomId: true },
  });
  const todayStr = daysAgoISO(0);
  await prisma.attendance.createMany({
    data: sampleAttStudents.map((st, idx) => ({
      studentId: st.id,
      classroomId: st.classroomId!,
      date: todayStr,
      status: idx % 18 === 0 ? "ABSENT" : idx % 15 === 0 ? "LATE" : "PRESENT",
      alertSent: idx % 18 === 0,
      remarks: idx % 18 === 0 ? "SMS alert triggered to guardian" : null,
      markedById: adminUser.id,
    })),
  });

  // Additional Certificates, Library Books & Issues, Gate Passes, Holidays, Homework, Expenses
  await prisma.certificate.createMany({
    data: [
      { certificateNo: "BON/2026-27/002", type: "BONAFIDE", studentId: student3.id, reason: "e-Kalyan Jharkhand ST Scholarship", conduct: "Good & Satisfactory", feeCleared: false, issuedByName: "Dr. Arvind Kumar Sinha" },
      { certificateNo: "CC/2026-27/001", type: "CHARACTER", studentId: student4.id, reason: "National Science Olympiad Registration", conduct: "Exemplary", feeCleared: true, issuedByName: "Dr. Arvind Kumar Sinha" },
      { certificateNo: "FPC/2026-27/001", type: "FEE_PAID", studentId: student5.id, reason: "Employer Children Education Reimbursement", conduct: "Exemplary", feeCleared: true, issuedByName: "Dr. Arvind Kumar Sinha" },
      { certificateNo: "BON/2026-27/003", type: "BONAFIDE", studentId: student2.id, reason: "Railway Student Concession Pass", conduct: "Good & Satisfactory", feeCleared: true, issuedByName: "Dr. Arvind Kumar Sinha" },
    ],
  });

  const extraBooksData = [
    { accessionNo: "LIB-JH-1004", title: "NCERT Science Textbook Class IX", author: "NCERT", category: "Science", isbn: "978-8174504920", shelf: "Rack A-3", totalCopies: 12, availableCopies: 10 },
    { accessionNo: "LIB-JH-1005", title: "Kshitij Bhag 2 — Hindi Class X", author: "NCERT", category: "Languages", isbn: "978-8174506443", shelf: "Rack D-1", totalCopies: 10, availableCopies: 9 },
    { accessionNo: "LIB-JH-1006", title: "First Flight — English Class X", author: "NCERT", category: "Languages", isbn: "978-8174506580", shelf: "Rack D-2", totalCopies: 10, availableCopies: 10 },
    { accessionNo: "LIB-JH-1007", title: "India and the Contemporary World II", author: "NCERT", category: "Social Science", isbn: "978-8174507075", shelf: "Rack C-1", totalCopies: 8, availableCopies: 7 },
    { accessionNo: "LIB-JH-1008", title: "R.S. Aggarwal Secondary School Mathematics", author: "R.S. Aggarwal", category: "Mathematics", isbn: "978-9352536825", shelf: "Rack B-2", totalCopies: 6, availableCopies: 5 },
    { accessionNo: "LIB-JH-1009", title: "Wren & Martin High School English Grammar", author: "P.C. Wren", category: "Languages", isbn: "978-9352530144", shelf: "Rack D-4", totalCopies: 7, availableCopies: 7 },
    { accessionNo: "LIB-JH-1010", title: "Panchatantra Illustrated Stories (Junior Wing)", author: "Vishnu Sharma", category: "Storybook", isbn: "978-8172344108", shelf: "Rack E-1", totalCopies: 15, availableCopies: 14 },
  ];
  await prisma.libraryBook.createMany({ data: extraBooksData });
  const createdBooks = await prisma.libraryBook.findMany({ where: { accessionNo: { in: ["LIB-JH-1004", "LIB-JH-1005", "LIB-JH-1008", "LIB-JH-1010"] } } });
  const sampleIssueStudents = await prisma.studentProfile.findMany({ take: 6, skip: 10, orderBy: { admissionNo: "asc" } });
  if (createdBooks.length >= 4 && sampleIssueStudents.length >= 4) {
    await prisma.libraryIssue.createMany({
      data: [
        { bookId: createdBooks[0].id, studentId: sampleIssueStudents[0].id, issuedDate: daysAgoISO(10), dueDate: daysAheadISO(4), status: "ISSUED" },
        { bookId: createdBooks[1].id, studentId: sampleIssueStudents[1].id, issuedDate: daysAgoISO(19), dueDate: daysAgoISO(5), status: "ISSUED" },
        { bookId: createdBooks[2].id, studentId: sampleIssueStudents[2].id, issuedDate: daysAgoISO(14), dueDate: daysAgoISO(1), returnDate: daysAgoISO(1), fineAmount: 0, status: "RETURNED" },
        { bookId: createdBooks[3].id, studentId: sampleIssueStudents[3].id, issuedDate: daysAgoISO(4), dueDate: daysAheadISO(10), status: "ISSUED" },
      ],
    });
  }

  await prisma.gatePass.createMany({
    data: [
      { passNo: "GP-2026-002", passType: "VISITOR", visitorName: "Smt. Sunita Barnwal", visitorPhone: "+91 98355-22001", purpose: "Submission of Class IX TC & Migration documents", approvedBy: "Dr. Arvind Kumar Sinha", inTime: "11:10 AM", outTime: null },
      { passNo: "GP-2026-003", passType: "STUDENT_EARLY_LEAVE", studentId: student2.id, visitorName: "Manoj Kumar Mahato", visitorPhone: "+91 94315-77001", purpose: "Dental appointment at Ramgarh Clinic", approvedBy: "Prof. Rajeshwar Mahto", inTime: "01:15 PM", outTime: "01:20 PM" },
      { passNo: "GP-2026-004", passType: "VISITOR", visitorName: "Inspecting Officer (BEO Mandu)", visitorPhone: "+91 94311-00210", purpose: "UDISE+ 2026-27 Verification Inspection", approvedBy: "Dr. Arvind Kumar Sinha", inTime: "10:05 AM", outTime: "12:30 PM" },
    ],
  });

  await prisma.homework.createMany({
    data: [
      { classroomId: class9A.id, subjectId: math.id, teacherId: teacher1.id, title: "NCERT Ch. 6 Lines & Angles — Ex 6.2", description: "Complete Q1 to Q6 with geometric proofs.", dueDate: daysAheadISO(2) },
      { classroomId: class9A.id, subjectId: hindi.id, teacherId: teacher3.id, title: "Kabir ki Sakhiyan — Bhavarth Lekhan", description: "Write meaning and poetic summary of any 4 couplets.", dueDate: daysAheadISO(3) },
      { classroomId: sectionTargets[0].classroomId, subjectId: english.id, teacherId: extraTeacherIds[0], title: "Phonics Tracing Sheet (A to M)", description: "Trace capital & small letters with colour crayons.", dueDate: daysAheadISO(1) },
      { classroomId: sectionTargets[6].classroomId, subjectId: science.id, teacherId: extraTeacherIds[1], title: "Parts of a Flowering Plant Diagram", description: "Draw and label root, stem, leaf, flower cleanly in EVS notebook.", dueDate: daysAheadISO(2) },
    ],
  });

  await prisma.expenseRecord.createMany({
    data: [
      { title: "JAC / Exam Answer Booklets & Printing", category: "SUPPLIES", amount: 22400, paidTo: "Ranchi Offset Printers", method: "BANK_TRANSFER", expenseDate: daysAgoISO(11) },
      { title: "Physics & Chemistry Lab Apparatus Refill", category: "SUPPLIES", amount: 16900, paidTo: "Chotanagpur Scientific Works", method: "UPI", expenseDate: daysAgoISO(8) },
      { title: "Diesel Fuel — BUS-R3 & BUS-R4", category: "TRANSPORT_FUEL", amount: 19200, paidTo: "Kuju Highway Petrol Pump", method: "UPI", expenseDate: daysAgoISO(3) },
      { title: "Campus CCTV & Classroom Fan Repair", category: "MAINTENANCE", amount: 8500, paidTo: "Ramgarh Electricals", method: "CASH", expenseDate: daysAgoISO(1) },
    ],
  });

  // Deduct approved leaves from balances so CL/SL/EL shown in HR match the leave history
  const approvedLeaves = await prisma.staffLeave.findMany({ where: { status: "APPROVED" } });
  for (const lv of approvedLeaves) {
    const days = Math.max(1, Math.round((new Date(lv.endDate).getTime() - new Date(lv.startDate).getTime()) / 86400000) + 1);
    const field = lv.leaveType === "CL" ? "clBalance" : lv.leaveType === "SL" ? "slBalance" : lv.leaveType === "EL" ? "elBalance" : null;
    if (field) {
      await prisma.teacherProfile.update({ where: { id: lv.teacherId }, data: { [field]: { decrement: days } } });
    }
  }

  void student5;
  console.log(`Seed complete! Total students: ${5 + bulkSpecs.length}, Teachers: ${3 + extraFacultySpecs.length}`);
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

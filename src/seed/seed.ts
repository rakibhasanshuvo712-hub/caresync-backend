import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { Appointment } from '../models/Appointment';
import { Department } from '../models/Department';
import { Doctor } from '../models/Doctor';
import { Review } from '../models/Review';
import { TimeSlot } from '../models/TimeSlot';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';

const departmentsSeed = [
  {
    name: 'Cardiology',
    slug: 'cardiology',
    description:
      'Heart health, hypertension management, ECG interpretation, and preventive cardiac care.',
    icon: 'HeartPulse',
  },
  {
    name: 'Neurology',
    slug: 'neurology',
    description:
      'Diagnosis and treatment of migraines, seizures, neuropathy, and neurological disorders.',
    icon: 'Brain',
  },
  {
    name: 'Pediatrics',
    slug: 'pediatrics',
    description:
      'Medical care for infants, children, and adolescents including growth and immunizations.',
    icon: 'Baby',
  },
  {
    name: 'Dermatology',
    slug: 'dermatology',
    description:
      'Skin, hair, and nail consultations for acne, eczema, allergies, and psoriasis.',
    icon: 'Sparkles',
  },
  {
    name: 'Orthopedics',
    slug: 'orthopedics',
    description:
      'Joint, bone, spine, and sports injury specialists for mobility and recovery.',
    icon: 'Bone',
  },
  {
    name: 'General Medicine',
    slug: 'general-medicine',
    description:
      'Primary care consultations, chronic disease management, fever triage, and checkups.',
    icon: 'Stethoscope',
  },
];

const verifiedDoctorsSeed = [
  {
    name: 'Dr. Farhana Rahman',
    email: 'farhana.rahman@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-farhana.jpg',
    department: 'Cardiology',
    specialty: 'Interventional Cardiologist',
    qualifications: ['MBBS', 'MD (Cardiology)', 'FACC'],
    registrationNumber: 'BMDC-A-48219',
    experienceYears: 14,
    clinicName: 'Square Heart Institute',
    location: 'Dhaka',
    consultationFee: 1500,
    rating: 4.9,
    reviewCount: 28,
    bio: 'Over 14 years of experience in preventive cardiology, echocardiography, and hypertension care.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Tanvir Ahmed',
    email: 'tanvir.ahmed@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-tanvir.jpg',
    department: 'Neurology',
    specialty: 'Consultant Neurologist',
    qualifications: ['MBBS', 'FCPS (Medicine)', 'MD (Neurology)'],
    registrationNumber: 'BMDC-A-51902',
    experienceYears: 11,
    clinicName: 'Evercare Neuro Center',
    location: 'Dhaka',
    consultationFee: 1400,
    rating: 4.8,
    reviewCount: 19,
    bio: 'Specialist in migraine disorders, stroke rehabilitation, and peripheral nerve evaluations.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Nusrat Jahan',
    email: 'nusrat.jahan@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-nusrat.jpg',
    department: 'Pediatrics',
    specialty: 'Pediatric & Neonatal Specialist',
    qualifications: ['MBBS', 'DCH', 'FCPS (Pediatrics)'],
    registrationNumber: 'BMDC-A-56411',
    experienceYears: 9,
    clinicName: 'United Children Clinic',
    location: 'Dhaka',
    consultationFee: 1000,
    rating: 4.9,
    reviewCount: 34,
    bio: 'Compassionate child healthcare physician focusing on growth monitoring, asthma, and nutrition.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Rafiqul Islam',
    email: 'rafiqul.islam@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-rafiqul.jpg',
    department: 'Dermatology',
    specialty: 'Clinical Dermatologist',
    qualifications: ['MBBS', 'DDV', 'MD (Dermatology)'],
    registrationNumber: 'BMDC-A-53880',
    experienceYears: 10,
    clinicName: 'Labaid Skin & Laser Clinic',
    location: 'Chattogram',
    consultationFee: 1200,
    rating: 4.7,
    reviewCount: 16,
    bio: 'Evidence-based dermatology for eczema, psoriasis, acne therapy, and allergy management.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Mahmudul Hasan',
    email: 'mahmudul.hasan@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-mahmudul.jpg',
    department: 'Orthopedics',
    specialty: 'Orthopedic & Spine Surgeon',
    qualifications: ['MBBS', 'MS (Orthopedics)'],
    registrationNumber: 'BMDC-A-49772',
    experienceYears: 12,
    clinicName: 'Apollo Joint Care Center',
    location: 'Chattogram',
    consultationFee: 1300,
    rating: 4.8,
    reviewCount: 22,
    bio: 'Expert in sports injuries, arthroscopy, arthritis management, and spine rehabilitation.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Sadia Chowdhury',
    email: 'sadia.chowdhury@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-sadia.jpg',
    department: 'General Medicine',
    specialty: 'Internal Medicine Physician',
    qualifications: ['MBBS', 'FCPS (Medicine)'],
    registrationNumber: 'BMDC-A-60214',
    experienceYears: 8,
    clinicName: 'CareSync Flagship Clinic',
    location: 'Sylhet',
    consultationFee: 800,
    rating: 4.9,
    reviewCount: 41,
    bio: 'Primary care specialist focused on diabetes, thyroid disorders, and preventive telehealth triage.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Kamrul Islam',
    email: 'kamrul.islam@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-mahmudul.jpg',
    department: 'Cardiology',
    specialty: 'Non-Invasive Cardiologist',
    qualifications: ['MBBS', 'FCPS (Cardiology)', 'MRCP'],
    registrationNumber: 'BMDC-A-47105',
    experienceYears: 15,
    clinicName: 'National Heart Care Dhaka',
    location: 'Dhaka',
    consultationFee: 1600,
    rating: 4.9,
    reviewCount: 37,
    bio: 'Senior cardiologist specializing in arrhythmia evaluation, echocardiography, and cardiac rehab.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Taslima Akter',
    email: 'taslima.akter@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-farhana.jpg',
    department: 'Neurology',
    specialty: 'Neuro-Medicine Specialist',
    qualifications: ['MBBS', 'MD (Neurology)'],
    registrationNumber: 'BMDC-A-52890',
    experienceYears: 10,
    clinicName: 'Popular Neuro & Spine Center',
    location: 'Chattogram',
    consultationFee: 1350,
    rating: 4.8,
    reviewCount: 24,
    bio: 'Dedicated to headache disorders, epilepsy management, vertigo, and nerve conduction reviews.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Ashraful Alam',
    email: 'ashraful.alam@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-tanvir.jpg',
    department: 'Pediatrics',
    specialty: 'Child & Adolescent Physician',
    qualifications: ['MBBS', 'MD (Pediatrics)'],
    registrationNumber: 'BMDC-A-57204',
    experienceYears: 11,
    clinicName: 'Green Life Children Hospital',
    location: 'Rajshahi',
    consultationFee: 900,
    rating: 4.8,
    reviewCount: 31,
    bio: 'Experienced pediatrician focused on newborn care, vaccination schedules, and childhood allergies.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Sharmin Sultana',
    email: 'sharmin.sultana@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-nusrat.jpg',
    department: 'Dermatology',
    specialty: 'Dermatologist & Allergist',
    qualifications: ['MBBS', 'DDV', 'FCPS (Dermatology)'],
    registrationNumber: 'BMDC-A-54911',
    experienceYears: 9,
    clinicName: 'ClearSkin Medical Clinic',
    location: 'Dhaka',
    consultationFee: 1150,
    rating: 4.9,
    reviewCount: 29,
    bio: 'Treats chronic eczema, fungal infections, hair loss, acne scarring, and sensitive skin care.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Zubayer Rahman',
    email: 'zubayer.rahman@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-rafiqul.jpg',
    department: 'Orthopedics',
    specialty: 'Trauma & Sports Orthopedic',
    qualifications: ['MBBS', 'D-Ortho', 'MS (Ortho)'],
    registrationNumber: 'BMDC-A-50348',
    experienceYears: 13,
    clinicName: 'OrthoCare Specialist Hospital',
    location: 'Dhaka',
    consultationFee: 1250,
    rating: 4.7,
    reviewCount: 21,
    bio: 'Specializes in knee & shoulder injuries, fracture follow-ups, osteoporosis, and posture therapy.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
  {
    name: 'Dr. Nabila Ferdous',
    email: 'nabila.ferdous@caresync.com',
    avatar:
      'https://caresync-frontend-rho.vercel.app/images/doctors/dr-sadia.jpg',
    department: 'General Medicine',
    specialty: 'Family & Telehealth Physician',
    qualifications: ['MBBS', 'MCPS (Medicine)'],
    registrationNumber: 'BMDC-A-61877',
    experienceYears: 7,
    clinicName: 'CareSync Telehealth Hub',
    location: 'Khulna',
    consultationFee: 700,
    rating: 4.9,
    reviewCount: 45,
    bio: 'Accessible primary care doctor helping families with fever triage, labs review, and chronic wellness.',
    consultationModes: ['In-Person', 'Online'] as const,
  },
];

const pendingDoctorsSeed = [
  {
    name: 'Dr. Imran Hossain',
    email: 'imran.hossain@caresync.com',
    avatar:
      'https://ui-avatars.com/api/?name=Imran+Hossain&background=F59E0B&color=fff&size=256',
    department: 'Cardiology',
    specialty: 'Clinical Cardiologist',
    qualifications: ['MBBS', 'MD (Cardiology)'],
    registrationNumber: 'BMDC-A-65120',
    experienceYears: 6,
    clinicName: 'Dhaka Heart Care',
    location: 'Dhaka',
    consultationFee: 1100,
    rating: 4.8,
    reviewCount: 0,
    bio: 'Cardiology specialist awaiting verification of BMDC license credentials.',
    licenseDocumentUrl: 'https://example.com/docs/bmdc-65120.pdf',
  },
  {
    name: 'Dr. Mehjabin Karim',
    email: 'mehjabin.karim@caresync.com',
    avatar:
      'https://ui-avatars.com/api/?name=Mehjabin+Karim&background=EC4899&color=fff&size=256',
    department: 'Dermatology',
    specialty: 'Aesthetic Dermatologist',
    qualifications: ['MBBS', 'DDV'],
    registrationNumber: 'BMDC-A-67432',
    experienceYears: 5,
    clinicName: 'Radiance Skin Studio',
    location: 'Dhaka',
    consultationFee: 950,
    rating: 4.8,
    reviewCount: 0,
    bio: 'Dermatologist specializing in clinical acne care and pediatric skin conditions.',
    licenseDocumentUrl: 'https://example.com/docs/bmdc-67432.pdf',
  },
];

async function seed(): Promise<void> {
  await connectDatabase();
  console.log('[SEED] Starting CareSync idempotent seed...');

  const adminHash = await bcrypt.hash(env.admin.password, 10);
  const doctorHash = await bcrypt.hash('Doctor@1234', 10);
  const patientHash = await bcrypt.hash('Patient@1234', 10);

  // 1. Admin account
  await User.updateOne(
    { email: env.admin.email },
    {
      $setOnInsert: {
        name: 'CareSync Admin',
        email: env.admin.email,
        passwordHash: adminHash,
        role: 'admin',
        phone: '+8801700000001',
        avatar:
          'https://ui-avatars.com/api/?name=CareSync+Admin&background=0F172A&color=fff&size=256',
      },
    },
    { upsert: true },
  );

  // 2. Demo Patient (role: "user")
  let patient = await User.findOne({ email: 'patient@caresync.com' });
  if (!patient) {
    patient = await User.create({
      name: 'Ayman Siddique',
      email: 'patient@caresync.com',
      passwordHash: patientHash,
      role: 'user',
      phone: '+8801711112233',
      location: 'Dhaka',
      bio: 'Tracking annual checkups and specialist consultations on CareSync.',
      avatar:
        'https://ui-avatars.com/api/?name=Ayman+Siddique&background=0EA5E9&color=fff&size=256',
    });
  }

  // 3. Departments
  for (const dept of departmentsSeed) {
    await Department.updateOne(
      { slug: dept.slug },
      { $setOnInsert: dept },
      { upsert: true },
    );
  }

  // 4. Verified Doctors + Upcoming TimeSlots
  const day1 = new Date(Date.now() + 1 * 86400000).toISOString().slice(0, 10);
  const day2 = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const createdVerified = [];

  for (const d of verifiedDoctorsSeed) {
    let user = await User.findOne({ email: d.email });
    if (!user) {
      user = await User.create({
        name: d.name,
        email: d.email,
        passwordHash: doctorHash,
        role: 'operator',
        avatar: d.avatar,
        clinicAffiliation: d.clinicName,
        location: d.location,
        bio: d.bio,
      });
    }

    let doc = await Doctor.findOne({ userId: user._id });
    if (!doc) {
      doc = await Doctor.create({
        userId: user._id,
        name: d.name,
        email: d.email,
        avatar: d.avatar,
        department: d.department,
        specialty: d.specialty,
        qualifications: d.qualifications,
        registrationNumber: d.registrationNumber,
        experienceYears: d.experienceYears,
        clinicName: d.clinicName,
        location: d.location,
        consultationFee: d.consultationFee,
        rating: d.rating,
        reviewCount: d.reviewCount,
        bio: d.bio,
        consultationModes: [...d.consultationModes],
        isVerified: true,
        verificationStatus: 'verified',
      });
    }
    createdVerified.push(doc);

    const slots = [
      { date: day1, startTime: '09:00', endTime: '09:30', mode: 'Online' as const },
      { date: day1, startTime: '11:00', endTime: '11:30', mode: 'In-Person' as const },
      { date: day2, startTime: '15:00', endTime: '15:30', mode: 'Online' as const },
      { date: day2, startTime: '17:30', endTime: '18:00', mode: 'In-Person' as const },
    ];

    for (const s of slots) {
      await TimeSlot.updateOne(
        {
          doctorId: doc._id,
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
        },
        {
          $setOnInsert: {
            doctorId: doc._id,
            doctorUserId: user._id,
            doctorName: doc.name,
            clinicAffiliation: doc.clinicName,
            date: s.date,
            startTime: s.startTime,
            endTime: s.endTime,
            consultationFee: doc.consultationFee,
            mode: s.mode,
            status: 'Available',
          },
        },
        { upsert: true },
      );
    }
  }

  // 5. Pending Doctors (for Admin Verification Tab)
  for (const p of pendingDoctorsSeed) {
    let user = await User.findOne({ email: p.email });
    if (!user) {
      user = await User.create({
        name: p.name,
        email: p.email,
        passwordHash: doctorHash,
        role: 'operator',
        avatar: p.avatar,
        clinicAffiliation: p.clinicName,
        location: p.location,
        bio: p.bio,
      });
    }

    await Doctor.updateOne(
      { userId: user._id },
      {
        $setOnInsert: {
          userId: user._id,
          name: p.name,
          email: p.email,
          avatar: p.avatar,
          department: p.department,
          specialty: p.specialty,
          qualifications: p.qualifications,
          registrationNumber: p.registrationNumber,
          experienceYears: p.experienceYears,
          clinicName: p.clinicName,
          location: p.location,
          consultationFee: p.consultationFee,
          rating: p.rating,
          reviewCount: p.reviewCount,
          bio: p.bio,
          consultationModes: ['In-Person', 'Online'],
          isVerified: false,
          verificationStatus: 'pending',
          licenseDocumentUrl: p.licenseDocumentUrl,
        },
      },
      { upsert: true },
    );
  }

  // 6. Sample Appointments & Transactions across multiple months for charts
  const sampleHistory = [
    { ref: 'CS-SEED-001', tx: 'CSTX-SEED-001', daysAgo: 62, docIdx: 0, status: 'Completed' as const, mode: 'Online' as const },
    { ref: 'CS-SEED-002', tx: 'CSTX-SEED-002', daysAgo: 35, docIdx: 0, status: 'Completed' as const, mode: 'In-Person' as const },
    { ref: 'CS-SEED-003', tx: 'CSTX-SEED-003', daysAgo: 18, docIdx: 1, status: 'Completed' as const, mode: 'Online' as const },
    { ref: 'CS-SEED-004', tx: 'CSTX-SEED-004', daysAgo: 7, docIdx: 2, status: 'Confirmed' as const, mode: 'In-Person' as const },
  ];

  for (const item of sampleHistory) {
    const exists = await Appointment.findOne({ bookingReference: item.ref });
    if (exists) continue;

    const doc = createdVerified[item.docIdx % createdVerified.length];
    const pastDateObj = new Date(Date.now() - item.daysAgo * 86400000);
    const pastDate = pastDateObj.toISOString().slice(0, 10);

    const slot = await TimeSlot.create({
      doctorId: doc._id,
      doctorUserId: doc.userId,
      doctorName: doc.name,
      clinicAffiliation: doc.clinicName,
      date: pastDate,
      startTime: '10:00',
      endTime: '10:30',
      consultationFee: doc.consultationFee,
      mode: item.mode,
      status: 'Booked',
    });

    const appt = await Appointment.create({
      bookingReference: item.ref,
      patientId: patient._id,
      patientName: patient.name,
      patientEmail: patient.email,
      patientPhone: patient.phone,
      doctorId: doc._id,
      doctorUserId: doc.userId,
      doctorName: doc.name,
      doctorSpecialty: doc.specialty,
      doctorRegistrationNumber: doc.registrationNumber,
      clinicAffiliation: doc.clinicName,
      department: doc.department,
      slotId: slot._id,
      date: pastDate,
      startTime: '10:00',
      endTime: '10:30',
      mode: item.mode,
      fee: doc.consultationFee,
      symptoms: 'Routine follow-up and specialist consultation.',
      status: item.status,
      attendance: item.status === 'Completed' ? 'Present' : 'Pending',
      paymentStatus: 'Paid',
      transactionId: item.tx,
      consultationNotes:
        item.status === 'Completed'
          ? 'Patient stable. Continue balanced diet and monitor metrics weekly.'
          : '',
      prescription:
        item.status === 'Completed'
          ? [
              {
                medicine: 'Vitamin D3',
                dosage: '1000 IU',
                frequency: 'Once daily',
                duration: '30 days',
                notes: 'Take after breakfast',
              },
            ]
          : [],
    });

    await Transaction.create({
      transactionId: item.tx,
      bookingReference: item.ref,
      appointmentId: appt._id,
      patientId: patient._id,
      patientName: patient.name,
      patientEmail: patient.email,
      doctorName: doc.name,
      amount: doc.consultationFee,
      currency: 'BDT',
      gateway: 'SSLCommerz',
      status: 'Paid',
      paidAt: pastDateObj,
    });

    if (item.ref === 'CS-SEED-001') {
      await Review.create({
        appointmentId: appt._id,
        patientId: patient._id,
        doctorId: doc._id,
        rating: 5,
        comment:
          'Dr. Farhana explained my results clearly and provided a practical care plan. Very smooth CareSync booking experience.',
        isFeatured: true,
      });
    }
  }

  console.log('[SEED] Completed successfully!');
  console.log(`  Admin:   ${env.admin.email} / ${env.admin.password}`);
  console.log('  Doctor:  farhana.rahman@caresync.com / Doctor@1234');
  console.log('  Patient: patient@caresync.com / Patient@1234');

  await disconnectDatabase();
}

seed().catch(async (err) => {
  console.error('[SEED] Failed:', err);
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});

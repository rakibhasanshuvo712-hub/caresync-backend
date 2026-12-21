import PDFDocument from 'pdfkit';
import type { IAppointment } from '../models/Appointment';

export function streamConsultationInvoicePdf(
  appointment: IAppointment,
  writableStream: NodeJS.WritableStream,
): void {
  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  doc.pipe(writableStream);

  doc
    .fillColor('#0D9488')
    .fontSize(22)
    .font('Helvetica-Bold')
    .text('CareSync Health', 50, 45);
  doc
    .fillColor('#475569')
    .fontSize(10)
    .font('Helvetica')
    .text('Next-Gen Telehealth & Specialist Care Platform', 50, 72)
    .text('support@caresync.com | https://caresync-health.vercel.app', 50, 86);

  doc
    .fillColor('#0F172A')
    .fontSize(16)
    .font('Helvetica-Bold')
    .text('CONSULTATION INVOICE', 360, 48, { align: 'right' });
  doc
    .fillColor('#475569')
    .fontSize(10)
    .font('Helvetica')
    .text(`Booking Ref: ${appointment.bookingReference}`, 360, 70, {
      align: 'right',
    })
    .text(`Status: ${appointment.paymentStatus.toUpperCase()}`, 360, 84, {
      align: 'right',
    });

  doc
    .moveTo(50, 112)
    .lineTo(545, 112)
    .strokeColor('#CBD5E1')
    .lineWidth(1)
    .stroke();

  const topY = 130;
  doc
    .fillColor('#0F172A')
    .fontSize(11)
    .font('Helvetica-Bold')
    .text('Patient Details', 50, topY);
  doc
    .fillColor('#334155')
    .fontSize(10)
    .font('Helvetica')
    .text(`Name: ${appointment.patientName}`, 50, topY + 18)
    .text(`Email: ${appointment.patientEmail}`, 50, topY + 34)
    .text(`Phone: ${appointment.patientPhone || 'N/A'}`, 50, topY + 50);

  doc
    .fillColor('#0F172A')
    .fontSize(11)
    .font('Helvetica-Bold')
    .text('Specialist Details', 310, topY);
  doc
    .fillColor('#334155')
    .fontSize(10)
    .font('Helvetica')
    .text(`Doctor: ${appointment.doctorName}`, 310, topY + 18)
    .text(`Specialty: ${appointment.doctorSpecialty}`, 310, topY + 34)
    .text(`Reg No: ${appointment.doctorRegistrationNumber}`, 310, topY + 50)
    .text(`Clinic: ${appointment.clinicAffiliation}`, 310, topY + 66);

  const boxY = 236;
  doc.roundedRect(50, boxY, 495, 76, 6).fillAndStroke('#F0FDFA', '#99F6E4');
  doc
    .fillColor('#0F766E')
    .fontSize(11)
    .font('Helvetica-Bold')
    .text('Appointment Summary', 66, boxY + 14);
  doc
    .fillColor('#1E293B')
    .fontSize(10)
    .font('Helvetica')
    .text(`Date: ${appointment.date}`, 66, boxY + 34)
    .text(
      `Time: ${appointment.startTime} - ${appointment.endTime}`,
      220,
      boxY + 34,
    )
    .text(`Mode: ${appointment.mode}`, 400, boxY + 34)
    .text(`Appointment Status: ${appointment.status}`, 66, boxY + 52)
    .text(
      `Transaction ID: ${appointment.transactionId || 'Pending'}`,
      220,
      boxY + 52,
    );

  const tableY = 344;
  doc.rect(50, tableY, 495, 26).fill('#0F172A');
  doc
    .fillColor('#FFFFFF')
    .fontSize(10)
    .font('Helvetica-Bold')
    .text('Description', 64, tableY + 8)
    .text('Mode', 320, tableY + 8)
    .text('Amount (BDT)', 440, tableY + 8, { width: 90, align: 'right' });

  const rowY = tableY + 26;
  doc
    .fillColor('#1E293B')
    .font('Helvetica')
    .text(`Specialist Consultation — ${appointment.department}`, 64, rowY + 10)
    .text(appointment.mode, 320, rowY + 10)
    .text(`${appointment.fee.toFixed(2)}`, 440, rowY + 10, {
      width: 90,
      align: 'right',
    });

  doc
    .moveTo(50, rowY + 34)
    .lineTo(545, rowY + 34)
    .strokeColor('#E2E8F0')
    .stroke();

  const totalY = rowY + 46;
  doc
    .fillColor('#0F172A')
    .fontSize(12)
    .font('Helvetica-Bold')
    .text('Total', 320, totalY)
    .text(`BDT ${appointment.fee.toFixed(2)}`, 420, totalY, {
      width: 110,
      align: 'right',
    });

  if (appointment.prescription?.length || appointment.consultationNotes) {
    let cursorY = totalY + 46;
    doc
      .fillColor('#0D9488')
      .fontSize(12)
      .font('Helvetica-Bold')
      .text('Digital Prescription & Consultation Notes', 50, cursorY);
    cursorY += 20;

    if (appointment.consultationNotes) {
      doc
        .fillColor('#1E293B')
        .fontSize(10)
        .font('Helvetica')
        .text(`Notes: ${appointment.consultationNotes}`, 50, cursorY, {
          width: 495,
        });
      cursorY += 28;
    }

    appointment.prescription?.forEach((med, idx) => {
      doc.text(
        `${idx + 1}. ${med.medicine} — ${med.dosage} (${med.frequency}) for ${med.duration}${med.notes ? ` [${med.notes}]` : ''}`,
        58,
        cursorY,
        { width: 485 },
      );
      cursorY += 16;
    });
  }

  doc
    .fillColor('#64748B')
    .fontSize(8.5)
    .font('Helvetica')
    .text(
      'Computer-generated receipt issued by CareSync Health. No signature required. ' +
        'For medical emergencies, contact emergency services immediately.',
      50,
      740,
      { width: 495, align: 'center' },
    );

  doc.end();
}

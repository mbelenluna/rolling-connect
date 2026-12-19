import { OnboardingDocument } from './onboarding-documents';

/** jsPDF's built-in fonts only cover Latin-1; replace anything outside it so the PDF never contains garbage glyphs. */
function latin1(s: string): string {
  return s.replace(/[^\u0020-\u00ff\n]/g, '?');
}

export async function renderSignedPdf(opts: {
  doc: OnboardingDocument;
  signedName: string;
  signedAt: Date;
  ipAddress: string | null;
  contentHash: string;
  accountEmail: string;
}): Promise<Buffer> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  const margin = 54;
  const width = pdf.internal.pageSize.getWidth() - margin * 2;
  const pageHeight = pdf.internal.pageSize.getHeight();
  let y = margin;

  const ensure = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      pdf.addPage();
      y = margin;
    }
  };
  const write = (text: string, size: number, style: 'normal' | 'bold', gap = 6) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(latin1(text), width) as string[];
    for (const line of lines) {
      ensure(size * 1.35);
      pdf.text(line, margin, y);
      y += size * 1.35;
    }
    y += gap;
  };

  write('Rolling Connect', 11, 'bold', 2);
  write(opts.doc.title, 18, 'bold', 2);
  write(`Version ${opts.doc.version}`, 10, 'normal', 14);
  for (const section of opts.doc.sections) {
    write(section.heading, 11, 'bold', 2);
    write(section.body, 10, 'normal', 10);
  }

  ensure(150);
  y += 8;
  pdf.setDrawColor(180);
  pdf.line(margin, y, margin + width, y);
  y += 18;
  write('ELECTRONICALLY SIGNED', 11, 'bold', 4);
  write(`Signed by: ${opts.signedName}`, 10, 'normal', 2);
  write(`Account: ${opts.accountEmail}`, 10, 'normal', 2);
  write(`Signed at (UTC): ${opts.signedAt.toISOString()}`, 10, 'normal', 2);
  if (opts.ipAddress) write(`IP address: ${opts.ipAddress}`, 10, 'normal', 2);
  write(`Document version: ${opts.doc.version}`, 10, 'normal', 2);
  write(`Document SHA-256: ${opts.contentHash}`, 8, 'normal', 2);

  return Buffer.from(pdf.output('arraybuffer'));
}

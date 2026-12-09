const fs = require("node:fs");
const path = require("node:path");
const PDFDocument = require("pdfkit");

const samplesDirectory = path.resolve(__dirname, "../../samples");
const outputPath = path.join(samplesDirectory, "trade_licence_kyc.pdf");
fs.mkdirSync(samplesDirectory, { recursive: true });

const document = new PDFDocument({
  size: "LETTER",
  margin: 56,
  info: {
    Title: "Synthetic Trade Licence and KYC Record",
    Author: "Synthetic underwriting sample generator",
    Subject: "Fictional trade licence with intentional test discrepancies",
  },
});
const output = fs.createWriteStream(outputPath);
document.pipe(output);

document
  .fillColor("#183f33")
  .font("Helvetica-Bold")
  .fontSize(18)
  .text("TRADE LICENCE", { align: "center" });
document
  .moveDown(0.35)
  .fillColor("#68766f")
  .font("Helvetica")
  .fontSize(9)
  .text("SYNTHETIC SAMPLE — NOT A VALID GOVERNMENT DOCUMENT", {
    align: "center",
  });
document.moveDown(1.7);

const entries = [
  ["Issuing authority", "Example Commerce Authority"],
  ["Licence number", "SYN-LIC-2025-0142"],
  ["Business name", "Example Harbor Fabrication Ltd"],
  ["Registered address", "10 Synthetic Wharf, Suite 201, Sample City"],
  ["Business activity", "Fabrication and metalworking"],
  ["Issue date", "2025-01-15"],
  ["Licence expiry date", "2028-06-30"],
  ["KYC evidence", "Not provided in this sample record"],
  ["UBO declaration", "Not provided"],
];

for (const [label, value] of entries) {
  document
    .fillColor("#65726c")
    .font("Helvetica-Bold")
    .fontSize(10)
    .text(`${label}:`, { continued: true });
  document
    .fillColor("#26372f")
    .font("Helvetica")
    .text(` ${value}`);
  document.moveDown(0.6);
}

document.moveDown(1.2);
document
  .fillColor("#8b9690")
  .font("Helvetica-Oblique")
  .fontSize(8)
  .text(
    "For software testing only. All names, entities, locations, identifiers, and figures are fictional.",
    { align: "center" },
  );
document.end();

output.on("finish", () => {
  console.log(`Generated ${outputPath}`);
});
output.on("error", (error) => {
  console.error("Unable to generate the synthetic PDF sample.", error);
  process.exitCode = 1;
});

// pdfkit loads its built-in fonts through "#standard-fonts/*" package imports inside functions, which Vercel's file
// tracer can't follow, so the deployed API crashed with "Cannot find module …/standard-fonts/Helvetica.cjs".
// Importing them here makes the tracer ship them (same .cjs files). pdfkit is pinned to @react-pdf's version.
import "pdfkit/standard-fonts/Courier";
import "pdfkit/standard-fonts/CourierBold";
import "pdfkit/standard-fonts/CourierBoldOblique";
import "pdfkit/standard-fonts/CourierOblique";
import "pdfkit/standard-fonts/Helvetica";
import "pdfkit/standard-fonts/HelveticaBold";
import "pdfkit/standard-fonts/HelveticaBoldOblique";
import "pdfkit/standard-fonts/HelveticaOblique";
import "pdfkit/standard-fonts/Symbol";
import "pdfkit/standard-fonts/TimesBold";
import "pdfkit/standard-fonts/TimesBoldItalic";
import "pdfkit/standard-fonts/TimesItalic";
import "pdfkit/standard-fonts/TimesRoman";
import "pdfkit/standard-fonts/ZapfDingbats";

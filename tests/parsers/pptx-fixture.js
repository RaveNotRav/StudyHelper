import JSZip from 'jszip';

const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function escapeXml(value) {
  return String(value)
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&apos;');
}

function paragraph(line) {
  const text = typeof line === 'string' ? line : line.text;
  const size = typeof line === 'string' ? 0 : line.size;
  const properties = size > 0 ? `<a:rPr sz="${size}"/>` : '';
  return `<a:p><a:r>${properties}<a:t>${escapeXml(text)}</a:t></a:r></a:p>`;
}

function slideXml(lines) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody>${lines.map(paragraph).join('')}</p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>`;
}

function slideRels(images) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${images
  .map(
    (name, index) =>
      `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${escapeXml(name)}"/>`,
  )
  .join('\n')}
</Relationships>`;
}

export async function makePptx(slides, media = {}) {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/></Types>',
  );

  for (const [name, bytes] of Object.entries(media)) {
    zip.file(`ppt/media/${name}`, bytes);
  }

  slides.forEach((slide, index) => {
    const number = index + 1;
    zip.file(`ppt/slides/slide${number}.xml`, slideXml(slide.lines));
    if (slide.images?.length) {
      zip.file(
        `ppt/slides/_rels/slide${number}.xml.rels`,
        slideRels(slide.images),
      );
    }
  });

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  if (typeof File !== 'undefined') {
    return new File([bytes], 'fixture.pptx', { type: PPTX_MIME });
  }

  const blob = new Blob([bytes], { type: PPTX_MIME });
  Object.defineProperty(blob, 'name', { value: 'fixture.pptx' });
  return blob;
}

export const TINY_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1xkAAAAASUVORK5CYII=',
  ),
  (value) => value.charCodeAt(0),
);

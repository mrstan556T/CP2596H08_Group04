import { actions, modal, $, btn, icon, toast } from './ui.js';

function lines(ctx, title, width) {
  const result = [];
  let line = '';
  for (const word of title.split(/\s+/)) {
    if (ctx.measureText(line + ' ' + word).width <= width) {
      line = (line + ' ' + word).trim();
      continue;
    }
    if (line) result.push(line);
    line = '';
    for (const char of word) {
      if (ctx.measureText(line + char).width > width) {
        result.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) result.push(line);
  return result;
}
function cover(ctx, image, x, y, w, h) {
  const ratio = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sw = w / ratio,
    sh = h / ratio;
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}
async function renderPoster(canvas, style, values, image) {
  await Promise.all([
    image.decode(),
    document.fonts.load('600 92px "Be Vietnam Pro"', values.title),
    document.fonts.load('italic 500 80px "Cormorant Garamond"', values.title),
    document.fonts.ready,
  ]);
  // Fixed file dimensions independent of screen density. No rendering loop.
  const ctx = canvas.getContext('2d');
  canvas.width = 1080;
  canvas.height = 1350;
  const ink = style ? '#193f37' : '#fffaf1';
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bg');
  if (style) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1080, 1350);
    cover(ctx, image, 58, 134, 964, 565);
  } else {
    cover(ctx, image, 0, 0, 1080, 1350);
    const fade = ctx.createLinearGradient(0, 0, 0, 1350);
    fade.addColorStop(0, '#0a131290');
    fade.addColorStop(0.26, '#0a131203');
    fade.addColorStop(0.58, '#0a1312a1');
    fade.addColorStop(1, '#0a1312fa');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 1080, 1350);
  }
  ctx.fillStyle = ink;
  ctx.font = '600 40px "Be Vietnam Pro"';
  ctx.fillText('Concordia', 60, 85);
  ctx.textAlign = 'right';
  ctx.font = '400 26px "Be Vietnam Pro"';
  ctx.fillText(values.subject, 1020, 82);
  ctx.textAlign = 'left';
  let size = style ? 148 : 122,
    words;
  do {
    ctx.font = style ? `italic 500 ${size}px "Cormorant Garamond"` : `600 ${size}px "Be Vietnam Pro"`;
    words = lines(ctx, values.title, 950);
    if (words.length * size * 1.16 <= (style ? 380 : 620) || size < 36) break;
    size -= 3;
  } while (true);
  words.forEach((line, i) => ctx.fillText(line, 58, 1050 - (words.length - i - 1) * size * 1.16, 960));
  ctx.fillRect(60, 1110, 960, 2);
  ctx.font = '500 36px "Be Vietnam Pro"';
  ctx.fillText(values.date, 60, 1196, 960);
  ctx.font = '400 30px "Be Vietnam Pro"';
  ctx.fillText(values.venue, 60, 1267, 960);
}
actions.posterStudio = async () => {
  const fields = $('[data-form=event]').elements;
  if (!fields.title.value.trim() || !fields.startDate.value) {
    toast('Enter an event name and start time to create a poster.');
    (!fields.title.value.trim() ? fields.title : fields.startDate).focus();
    return;
  }
  const values = {
    title: fields.title.value.trim(),
    date: $('#printDate').textContent,
    subject: fields.categoryId.value ? fields.categoryId.selectedOptions[0].text : '',
    venue: fields.hideVenue.checked ? 'Location revealed after booking' : fields.venue.value.trim(),
  };
  const image = $('.draft-art img');
  const d = modal(
    'Event poster',
    `<div class="row center">${btn('Full bleed', 'design', 0, 'active')}${btn('Magazine', 'design', 1)}</div><canvas class="export-preview" aria-label="Event poster"></canvas><button type="button" class="primary save-png" disabled>${icon('download')} Download PNG · 1080 × 1350</button>`,
    'poster-dialog',
  );
  const canvas = $('canvas', d),
    download = $('.save-png', d);
  async function draw(style) {
    download.disabled = true;
    try {
      await renderPoster(canvas, style, values, image);
      download.disabled = false;
    } catch {
      toast('Unable to load the cover. Try another image.');
    }
  }
  for (const b of d.querySelectorAll('[data-do=design]'))
    b.onclick = () => {
      for (const item of d.querySelectorAll('[data-do=design]')) item.classList.toggle('active', b === item);
      draw(+b.dataset.id);
    };
  download.onclick = () =>
    canvas.toBlob((blob) => {
      if (!blob) {
        toast('Could not export the poster.');
        return;
      }
      const a = document.createElement('a');
      a.download = 'concordia-poster.png';
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, 'image/png');
  await draw(0);
};

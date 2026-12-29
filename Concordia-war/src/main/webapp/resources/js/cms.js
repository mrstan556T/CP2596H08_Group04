// cms.js | Concordia Group 04 | Freeform multi-element canvas CMS (inspired by TaxonomyCmsEditor)
import { esc, icon } from './ui.js';

const CANVAS_DESIGN_WIDTH = 1000;
const SNAP_THRESHOLD = 1.1;
const WIDTH_SNAP_THRESHOLD = 0.9;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_BLOCKS = 20;
const MAX_ELEMENTS = 40;

let seq = 0;
const uid = (prefix = 'el') => `${prefix}_${Date.now().toString(36)}_${(++seq).toString(36)}`;

function normalizeHex(val, fallback = '#ffffff') {
  if (typeof val !== 'string') return fallback;
  const s = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return fallback;
}

function isDarkColor(hex) {
  const clean = normalizeHex(hex, '#ffffff').slice(1);
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

function safeImageSrc(src) {
  if (typeof src !== 'string') return '';
  const s = src.trim();
  if (!s) return '';
  if (
    s.startsWith('data:image/jpeg;base64,') ||
    s.startsWith('data:image/png;base64,') ||
    s.startsWith('data:image/webp;base64,') ||
    s.startsWith('media/') ||
    s.startsWith('resources/assets/') ||
    s.startsWith('blob:')
  ) {
    return s;
  }
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch {}
  return '';
}

function getDesktopFontSize(el) {
  const isHeading = el.type === 'heading';
  const base = Number(el.fontSize) || (isHeading ? 34 : 16);
  const cqw = +(base / (CANVAS_DESIGN_WIDTH / 100)).toFixed(3);
  const minPx = isHeading ? Math.min(18, base) : Math.min(12, base);
  const maxPx = Math.round(base * 1.28);
  return `clamp(${minPx}px, ${cqw}cqw, ${maxPx}px)`;
}

function createDefaultBlock() {
  return {
    id: uid('blk'),
    block_type: 'canvas',
    bg_color: '#ffffff',
    height: 520,
    elements: [],
  };
}

function normalizeElements(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, MAX_ELEMENTS)
    .map((el) => {
      if (!el || typeof el !== 'object') return null;
      const type = ['heading', 'text', 'image'].includes(el.type) ? el.type : null;
      if (!type) return null;
      if (type === 'image') {
        return {
          id: typeof el.id === 'string' && el.id ? el.id : uid('el'),
          type: 'image',
          src: safeImageSrc(el.src || el.url || ''),
          x: Number.isFinite(Number(el.x)) ? Number(el.x) : 8,
          y: Number.isFinite(Number(el.y)) ? Number(el.y) : 12,
          width: Number.isFinite(Number(el.width)) ? Math.max(8, Math.min(100, Number(el.width))) : 38,
          height: Number.isFinite(Number(el.height)) ? Math.max(8, Math.min(100, Number(el.height))) : 42,
          objectFit: el.objectFit === 'contain' ? 'contain' : 'cover',
          borderRadius: Number.isFinite(Number(el.borderRadius)) ? Math.max(0, Math.min(48, Number(el.borderRadius))) : 8,
        };
      }
      const isHeading = type === 'heading';
      return {
        id: typeof el.id === 'string' && el.id ? el.id : uid('el'),
        type,
        content: String(el.content ?? (isHeading ? 'New heading' : 'Double click to edit text')).slice(0, 8000),
        x: Number.isFinite(Number(el.x)) ? Number(el.x) : 6,
        y: Number.isFinite(Number(el.y)) ? Number(el.y) : 10,
        width: Number.isFinite(Number(el.width)) ? Math.max(8, Math.min(100, Number(el.width))) : isHeading ? 52 : 46,
        fontSize: Number.isFinite(Number(el.fontSize)) ? Math.max(10, Math.min(96, Number(el.fontSize))) : isHeading ? 34 : 16,
        color: normalizeHex(el.color, '#111111'),
        fontWeight: el.fontWeight || (isHeading ? '800' : '400'),
        fontStyle: el.fontStyle === 'italic' ? 'italic' : 'normal',
        textAlign: ['left', 'center', 'right'].includes(el.textAlign) ? el.textAlign : 'left',
      };
    })
    .filter(Boolean);
}

export function normalizeBlocks(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return [];
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, MAX_BLOCKS)
    .map((b) => {
      if (!b || typeof b !== 'object') return null;
      return {
        id: typeof b.id === 'string' && b.id ? b.id : uid('blk'),
        block_type: 'canvas',
        bg_color: normalizeHex(b.bg_color, '#ffffff'),
        height: Number.isFinite(Number(b.height)) ? Math.max(240, Math.min(2400, Math.round(Number(b.height)))) : 520,
        elements: normalizeElements(b.elements),
      };
    })
    .filter(Boolean);
}

function findBestSnap(rawPos, offsets, targets, threshold) {
  let bestDiff = threshold;
  let snappedPos = rawPos;
  let guidePos = null;
  offsets.forEach((offset) => {
    const edge = rawPos + offset;
    targets.forEach((target) => {
      const diff = Math.abs(edge - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        snappedPos = +(target - offset).toFixed(2);
        guidePos = target;
      }
    });
  });
  return { snappedPos, guidePos };
}

function rescaleElementsForHeight(elements, oldHeight, newHeight) {
  if (!Array.isArray(elements) || !oldHeight || !newHeight || oldHeight === newHeight) return elements || [];
  const ratio = oldHeight / newHeight;
  return elements.map((el) => {
    if (el.type === 'image') {
      const nextH = Math.max(4, Math.min(100, +((el.height ?? 30) * ratio).toFixed(2)));
      const nextY = Math.max(0, Math.min(100 - nextH, +((el.y ?? 0) * ratio).toFixed(2)));
      return { ...el, y: nextY, height: nextH };
    }
    const nextY = Math.max(0, Math.min(95, +((el.y ?? 0) * ratio).toFixed(2)));
    return { ...el, y: nextY };
  });
}

function readImageFile(file, onOk, onErr) {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return onErr('Choose a PNG, JPEG or WebP image.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return onErr('Choose an image no larger than 10 MB.');
  }
  const reader = new FileReader();
  reader.onerror = () => onErr('Unable to read this image.');
  reader.onload = () => onOk(String(reader.result || ''));
  reader.readAsDataURL(file);
}

export function cmsCanvasHtml() {
  return `<section class="cms-canvas-stage" id="cmsCanvasStage" aria-label="Event content blocks"></section>`;
}

export function cmsInspectorHtml() {
  return `<div class="cms-inspector" id="cmsInspector"></div>`;
}

export function renderCmsReadOnly(raw) {
  const blocks = normalizeBlocks(raw);
  if (!blocks.length) return '';
  return `<div class="cms-readonly">${blocks
    .map((block) => {
      const aspect = `${CANVAS_DESIGN_WIDTH} / ${block.height || 520}`;
      const els = (block.elements || [])
        .map((el) => {
          const pos = `position:absolute;left:${el.x}%;top:${el.y}%;width:${el.width}%;`;
          if (el.type === 'image') {
            if (!el.src) return '';
            return `<div style="${pos}height:${el.height}%;overflow:hidden;border-radius:${el.borderRadius || 0}px;"><img src="${esc(el.src)}" alt="" style="width:100%;height:100%;object-fit:${el.objectFit || 'cover'};display:block;"></div>`;
          }
          const fs = getDesktopFontSize(el);
          return `<div style="${pos}color:${esc(el.color)};font-size:${fs};font-weight:${esc(el.fontWeight)};font-style:${esc(el.fontStyle)};text-align:${esc(el.textAlign)};line-height:${el.type === 'heading' ? '1.2' : '1.55'};white-space:pre-wrap;word-break:break-word;">${esc(el.content)}</div>`;
        })
        .join('');
      return `<div class="cms-ro-block" style="position:relative;width:100%;aspect-ratio:${aspect};background:${esc(block.bg_color)};overflow:hidden;container-type:inline-size;border-radius:10px;border:1px solid #e4e4e7;">${els}</div>`;
    })
    .join('')}</div>`;
}

export function mountCms(form, onChange) {
  const stage = form.querySelector('#cmsCanvasStage');
  const inspector = form.querySelector('#cmsInspector');
  const hiddenInput = form.elements.contentBlocks;
  if (!stage || !inspector || !hiddenInput) return;

  let blocks = normalizeBlocks(hiddenInput.value);
  if (!blocks.length) blocks = [createDefaultBlock()];

  let activeBlockIdx = 0;
  let selectedElId = null;
  let editingElId = null;
  let showGrid = false;
  let snapEnabled = true;
  let fileError = '';

  const getActiveBlock = () => blocks[activeBlockIdx] || null;
  const getSelectedEl = () => {
    const blk = getActiveBlock();
    return blk?.elements.find((e) => e.id === selectedElId) || null;
  };

  const sync = () => {
    hiddenInput.value = JSON.stringify(blocks);
    if (typeof onChange === 'function') onChange(blocks);
  };

  const refreshIcons = () => {
    if (window.lucide?.createIcons) window.lucide.createIcons();
  };

  const getElementHeightPct = (blkEl, el, rectH) => {
    if (el.type === 'image') return el.height ?? 30;
    const node = blkEl?.querySelector(`[data-canvas-el="${CSS.escape(el.id)}"]`);
    if (node && rectH > 0) return (node.getBoundingClientRect().height / rectH) * 100;
    return 8;
  };

  const buildSnapTargets = (blk, blkEl, excludeId, rectH) => {
    const xSet = new Set([4, 50, 96]);
    const ySet = new Set([50]);
    const otherWidths = [];
    (blk.elements || []).forEach((other) => {
      if (other.id === excludeId) return;
      const ox = other.x ?? 0;
      const ow = other.width ?? 30;
      const oy = other.y ?? 0;
      const oh = getElementHeightPct(blkEl, other, rectH);
      xSet.add(+ox.toFixed(2));
      xSet.add(+(ox + ow / 2).toFixed(2));
      xSet.add(+(ox + ow).toFixed(2));
      ySet.add(+oy.toFixed(2));
      ySet.add(+(oy + oh / 2).toFixed(2));
      ySet.add(+(oy + oh).toFixed(2));
      otherWidths.push(ow);
    });
    return { xTargets: Array.from(xSet), yTargets: Array.from(ySet), otherWidths };
  };

  const updateGuides = (blkEl, vList = [], hList = []) => {
    const layer = blkEl?.querySelector('.cms-guides');
    if (!layer) return;
    layer.innerHTML =
      vList.map((x) => `<span class="cms-guide-v" style="left:${x}%"></span>`).join('') +
      hList.map((y) => `<span class="cms-guide-h" style="top:${y}%"></span>`).join('');
  };

  const applyElStyle = (node, el) => {
    if (!node) return;
    node.style.left = `${el.x}%`;
    node.style.top = `${el.y}%`;
    node.style.width = `${el.width}%`;
    if (el.type === 'image') {
      node.style.height = `${el.height}%`;
      const img = node.querySelector('img');
      if (img) {
        img.style.objectFit = el.objectFit || 'cover';
        img.style.borderRadius = `${el.borderRadius || 0}px`;
      }
      node.style.borderRadius = `${el.borderRadius || 0}px`;
    } else {
      node.style.fontSize = getDesktopFontSize(el);
      node.style.color = el.color;
      node.style.fontWeight = el.fontWeight;
      node.style.fontStyle = el.fontStyle;
      node.style.textAlign = el.textAlign;
    }
  };

  const renderHandles = (type) => {
    const dirs = type === 'image' ? ['nw', 'ne', 'sw', 'se'] : ['w', 'e', 'sw', 'se'];
    return dirs
      .map((d) => `<span class="cms-handle cms-handle-${d}" data-resize-dir="${d}"></span>`)
      .join('');
  };

  const renderStage = () => {
    if (!blocks.length) {
      stage.innerHTML = `<div class="cms-empty-stage">
        ${icon('layout-panel-top', 28)}
        <h3>No canvas blocks yet</h3>
        <p>Add a block from the right panel or click below to start designing freely.</p>
        <button type="button" class="cms-btn cms-btn-primary" data-cms-cmd="addBlock">${icon('plus', 15)} Add block</button>
      </div>`;
      refreshIcons();
      return;
    }

    stage.innerHTML = blocks
      .map((blk, bIdx) => {
        const isActive = bIdx === activeBlockIdx;
        const dark = isDarkColor(blk.bg_color);
        const gridClass = showGrid ? `is-grid ${dark ? 'is-dark' : ''}` : '';
        const aspect = `${CANVAS_DESIGN_WIDTH} / ${blk.height}`;
        const elementsHtml = blk.elements
          .map((el) => {
            const isSel = isActive && el.id === selectedElId;
            const isEdit = isSel && editingElId === el.id;
            const baseStyle = `left:${el.x}%;top:${el.y}%;width:${el.width}%;${el.type === 'image' ? `height:${el.height}%;border-radius:${el.borderRadius || 0}px;` : `font-size:${getDesktopFontSize(el)};color:${esc(el.color)};font-weight:${esc(el.fontWeight)};font-style:${esc(el.fontStyle)};text-align:${esc(el.textAlign)};line-height:${el.type === 'heading' ? '1.2' : '1.55'};`}`;
            let inner = '';
            if (el.type === 'image') {
              inner = el.src
                ? `<img src="${esc(el.src)}" alt="" draggable="false" style="width:100%;height:100%;object-fit:${el.objectFit || 'cover'};border-radius:${el.borderRadius || 0}px;display:block;">`
                : `<div class="cms-el-img-empty">${icon('image', 20)}<span>No image</span></div>`;
            } else if (isEdit) {
              inner = `<textarea class="cms-inline-editor" data-edit-el="${esc(el.id)}" style="font-size:inherit;color:inherit;font-weight:inherit;font-style:inherit;text-align:inherit;line-height:inherit;">${esc(el.content)}</textarea>`;
            } else {
              inner = `<div class="cms-el-text">${esc(el.content)}</div>`;
            }
            return `<div class="cms-el cms-el-${el.type} ${isSel ? 'is-selected' : ''} ${isEdit ? 'is-editing' : ''}" data-canvas-el="${esc(el.id)}" data-block-idx="${bIdx}" style="${baseStyle}">${inner}${isSel && !isEdit ? renderHandles(el.type) : ''}</div>`;
          })
          .join('');

        return `<div class="cms-canvas-block ${isActive ? 'is-active' : ''} ${gridClass}" data-block-idx="${bIdx}" style="aspect-ratio:${aspect};background:${esc(blk.bg_color)};">
          <div class="cms-guides" aria-hidden="true"></div>
          <div class="cms-block-hud">
            <span class="cms-block-badge ${isActive ? 'is-active' : ''}">Block ${bIdx + 1}</span>
            <div class="cms-block-hud-actions">
              <button type="button" class="cms-hud-btn" data-cms-cmd="moveBlockUp" data-block-idx="${bIdx}" ${bIdx === 0 ? 'disabled' : ''} title="Move up" aria-label="Move block up">${icon('arrow-up', 13)}</button>
              <button type="button" class="cms-hud-btn" data-cms-cmd="moveBlockDown" data-block-idx="${bIdx}" ${bIdx === blocks.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move block down">${icon('arrow-down', 13)}</button>
              <button type="button" class="cms-hud-btn is-danger" data-cms-cmd="deleteBlock" data-block-idx="${bIdx}" title="Delete block" aria-label="Delete block">${icon('trash-2', 13)}</button>
            </div>
          </div>
          ${blk.elements.length === 0 ? `<div class="cms-block-hint">Add heading, text or image from the Builder panel</div>` : ''}
          ${elementsHtml}
          <div class="cms-block-resize" data-resize-block="${bIdx}" title="Drag to resize block height"><span></span></div>
        </div>`;
      })
      .join('') +
      `<div class="cms-stage-footer">
        <button type="button" class="cms-btn" data-cms-cmd="addBlock">${icon('plus', 15)} Add block</button>
      </div>`;

    refreshIcons();
    if (editingElId) {
      const ta = stage.querySelector(`[data-edit-el="${CSS.escape(editingElId)}"]`);
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        ta.style.height = 'auto';
        ta.style.height = ta.scrollHeight + 'px';
      }
    }
  };

  const renderInspector = () => {
    const blk = getActiveBlock();
    const sel = getSelectedEl();

    const blockPills = blocks
      .map(
        (_, i) =>
          `<button type="button" class="cms-pill ${i === activeBlockIdx ? 'is-active' : ''}" data-cms-cmd="selectBlock" data-block-idx="${i}">Block ${i + 1}</button>`,
      )
      .join('');

    const addSection = `<div class="cms-ins-section">
      <div class="cms-ins-title">Add to block ${blocks.length ? activeBlockIdx + 1 : ''}</div>
      <div class="cms-add-grid">
        <button type="button" class="cms-tool-card" data-cms-cmd="addEl" data-el-type="heading">${icon('heading', 16)}<span>Heading</span></button>
        <button type="button" class="cms-tool-card" data-cms-cmd="addEl" data-el-type="text">${icon('type', 16)}<span>Text</span></button>
        <label class="cms-tool-card">${icon('image', 16)}<span>Image</span><input type="file" accept="image/jpeg,image/png,image/webp" data-cms-new-image hidden></label>
      </div>
      ${fileError ? `<p class="cms-ins-error" role="alert">${esc(fileError)}</p>` : ''}
    </div>`;

    const blocksSection = `<div class="cms-ins-section">
      <div class="cms-ins-head">
        <span class="cms-ins-title">Blocks</span>
        <button type="button" class="cms-mini-btn" data-cms-cmd="addBlock">${icon('plus', 13)} New block</button>
      </div>
      <div class="cms-pill-list">${blockPills || '<span class="cms-muted">No blocks</span>'}</div>
    </div>`;

    const canvasSection = blk
      ? `<div class="cms-ins-section">
          <div class="cms-ins-title">Block ${activeBlockIdx + 1} settings</div>
          <div class="cms-ins-row2">
            <label class="cms-ins-field"><span>Background</span>
              <span class="theme-color-control">
                <input type="color" data-cms-block-prop="bg_color" value="${esc(blk.bg_color)}">
                <input type="text" data-cms-block-prop="bg_color_text" value="${esc(blk.bg_color)}" maxlength="7">
              </span>
            </label>
            <label class="cms-ins-field"><span>Height px</span>
              <input type="number" data-cms-block-prop="height" min="240" max="2400" step="10" value="${blk.height}">
            </label>
          </div>
          <div class="cms-ins-row2">
            <button type="button" class="cms-toggle-btn ${showGrid ? 'is-active' : ''}" data-cms-cmd="toggleGrid">${icon('grid-3x3', 14)} Grid</button>
            <button type="button" class="cms-toggle-btn ${snapEnabled ? 'is-active' : ''}" data-cms-cmd="toggleSnap">${icon('magnet', 14)} Snap</button>
          </div>
        </div>`
      : '';

    let elSection = '';
    if (sel) {
      if (sel.type === 'image') {
        elSection = `<div class="cms-ins-section">
          <div class="cms-ins-head">
            <span class="cms-ins-title">Image</span>
            <div class="cms-ins-actions">
              <button type="button" class="cms-icon-btn" data-cms-cmd="dupEl" title="Duplicate">${icon('copy', 14)}</button>
              <button type="button" class="cms-icon-btn cms-danger" data-cms-cmd="delEl" title="Delete">${icon('trash-2', 14)}</button>
            </div>
          </div>
          <label class="cms-btn cms-btn-full">${icon('image-plus', 14)} Replace image<input type="file" accept="image/jpeg,image/png,image/webp" data-cms-replace-image hidden></label>
          <div class="cms-ins-row2">
            <label class="cms-ins-field"><span>Fit</span>
              <div class="cms-seg">
                <button type="button" class="${sel.objectFit === 'cover' ? 'is-active' : ''}" data-cms-el-btn="objectFit" data-val="cover">Cover</button>
                <button type="button" class="${sel.objectFit === 'contain' ? 'is-active' : ''}" data-cms-el-btn="objectFit" data-val="contain">Contain</button>
              </div>
            </label>
            <label class="cms-ins-field"><span>Radius px</span>
              <input type="number" data-cms-el-prop="borderRadius" min="0" max="48" value="${sel.borderRadius || 0}">
            </label>
          </div>
          <div class="cms-ins-row4">
            <label class="cms-ins-field"><span>X</span><input type="number" data-cms-el-prop="x" step="1" value="${Math.round(sel.x)}"></label>
            <label class="cms-ins-field"><span>Y</span><input type="number" data-cms-el-prop="y" step="1" value="${Math.round(sel.y)}"></label>
            <label class="cms-ins-field"><span>W</span><input type="number" data-cms-el-prop="width" min="8" max="100" value="${Math.round(sel.width)}"></label>
            <label class="cms-ins-field"><span>H</span><input type="number" data-cms-el-prop="height" min="8" max="100" value="${Math.round(sel.height)}"></label>
          </div>
        </div>`;
      } else {
        const isBold = sel.fontWeight === '700' || sel.fontWeight === '800' || sel.fontWeight === 'bold';
        elSection = `<div class="cms-ins-section">
          <div class="cms-ins-head">
            <span class="cms-ins-title">${sel.type === 'heading' ? 'Heading' : 'Text'}</span>
            <div class="cms-ins-actions">
              <button type="button" class="cms-icon-btn" data-cms-cmd="dupEl" title="Duplicate">${icon('copy', 14)}</button>
              <button type="button" class="cms-icon-btn cms-danger" data-cms-cmd="delEl" title="Delete">${icon('trash-2', 14)}</button>
            </div>
          </div>
          <label class="cms-ins-field"><span>Content</span>
            <textarea class="cms-ins-textarea" data-cms-el-prop="content">${esc(sel.content)}</textarea>
          </label>
          <div class="cms-ins-row2">
            <label class="cms-ins-field"><span>Size px</span>
              <input type="number" data-cms-el-prop="fontSize" min="10" max="96" value="${sel.fontSize}">
            </label>
            <label class="cms-ins-field"><span>Color</span>
              <span class="theme-color-control">
                <input type="color" data-cms-el-prop="color" value="${esc(sel.color)}">
                <input type="text" data-cms-el-prop="color_text" value="${esc(sel.color)}" maxlength="7">
              </span>
            </label>
          </div>
          <div class="cms-style-bar">
            <button type="button" class="${isBold ? 'is-active' : ''}" data-cms-el-btn="toggleBold" title="Bold">${icon('bold', 14)}</button>
            <button type="button" class="${sel.fontStyle === 'italic' ? 'is-active' : ''}" data-cms-el-btn="toggleItalic" title="Italic">${icon('italic', 14)}</button>
            <span class="cms-sep"></span>
            <button type="button" class="${sel.textAlign === 'left' ? 'is-active' : ''}" data-cms-el-btn="textAlign" data-val="left" title="Align left">${icon('align-left', 14)}</button>
            <button type="button" class="${sel.textAlign === 'center' ? 'is-active' : ''}" data-cms-el-btn="textAlign" data-val="center" title="Align center">${icon('align-center', 14)}</button>
            <button type="button" class="${sel.textAlign === 'right' ? 'is-active' : ''}" data-cms-el-btn="textAlign" data-val="right" title="Align right">${icon('align-right', 14)}</button>
          </div>
          <div class="cms-ins-row3">
            <label class="cms-ins-field"><span>X</span><input type="number" data-cms-el-prop="x" step="1" value="${Math.round(sel.x)}"></label>
            <label class="cms-ins-field"><span>Y</span><input type="number" data-cms-el-prop="y" step="1" value="${Math.round(sel.y)}"></label>
            <label class="cms-ins-field"><span>W</span><input type="number" data-cms-el-prop="width" min="8" max="100" value="${Math.round(sel.width)}"></label>
          </div>
        </div>`;
      }
    } else if (blk) {
      elSection = `<div class="cms-ins-section"><p class="cms-muted">Click any element inside a block to move, resize or style it. Double click text to edit directly.</p></div>`;
    }

    inspector.innerHTML = `${blocksSection}${addSection}${canvasSection}${elSection}`;
    refreshIcons();
  };

  const renderAll = () => {
    renderStage();
    renderInspector();
    sync();
  };

  const addElement = (type, extra = {}) => {
    if (!blocks.length) blocks.push(createDefaultBlock());
    const blk = getActiveBlock();
    if (!blk || blk.elements.length >= MAX_ELEMENTS) return;
    const dark = isDarkColor(blk.bg_color);
    const offsetY = Math.min(72, 10 + blk.elements.length * 7);
    const id = uid('el');
    let item;
    if (type === 'heading') {
      item = {
        id,
        type: 'heading',
        content: 'New heading',
        x: 6,
        y: offsetY,
        width: 52,
        fontSize: 34,
        color: dark ? '#ffffff' : '#111111',
        fontWeight: '800',
        fontStyle: 'normal',
        textAlign: 'left',
      };
    } else if (type === 'text') {
      item = {
        id,
        type: 'text',
        content: 'Double click to write details here',
        x: 6,
        y: offsetY,
        width: 46,
        fontSize: 16,
        color: dark ? '#e4e4e7' : '#27272a',
        fontWeight: '400',
        fontStyle: 'normal',
        textAlign: 'left',
      };
    } else {
      item = {
        id,
        type: 'image',
        src: extra.src || '',
        x: 8,
        y: offsetY,
        width: 38,
        height: 42,
        objectFit: 'cover',
        borderRadius: 8,
      };
    }
    blk.elements.push(item);
    selectedElId = id;
    editingElId = null;
    fileError = '';
    renderAll();
  };

  // Stage pointer interactions: select, drag, resize, block height resize
  stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;

    const blockResizeHandle = e.target.closest('[data-resize-block]');
    if (blockResizeHandle) {
      e.preventDefault();
      e.stopPropagation();
      const bIdx = Number(blockResizeHandle.dataset.resizeBlock);
      const blk = blocks[bIdx];
      const blkEl = stage.querySelector(`.cms-canvas-block[data-block-idx="${bIdx}"]`);
      if (!blk || !blkEl) return;
      activeBlockIdx = bIdx;
      const startY = e.clientY;
      const rect = blkEl.getBoundingClientRect();
      const scale = CANVAS_DESIGN_WIDTH / (rect.width || CANVAS_DESIGN_WIDTH);
      const origH = blk.height;
      const origEls = blk.elements.map((el) => ({ ...el }));

      const onMove = (ev) => {
        const nextH = Math.max(240, Math.min(2400, Math.round(origH + (ev.clientY - startY) * scale)));
        blk.height = nextH;
        blk.elements = rescaleElementsForHeight(origEls, origH, nextH);
        blkEl.style.aspectRatio = `${CANVAS_DESIGN_WIDTH} / ${nextH}`;
        blk.elements.forEach((el) => applyElStyle(blkEl.querySelector(`[data-canvas-el="${CSS.escape(el.id)}"]`), el));
        const hInput = inspector.querySelector('[data-cms-block-prop="height"]');
        if (hInput) hInput.value = String(nextH);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        sync();
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    const resizeHandle = e.target.closest('[data-resize-dir]');
    if (resizeHandle) {
      e.preventDefault();
      e.stopPropagation();
      const elNode = resizeHandle.closest('[data-canvas-el]');
      const blkEl = elNode?.closest('.cms-canvas-block');
      if (!elNode || !blkEl) return;
      const bIdx = Number(blkEl.dataset.blockIdx);
      const blk = blocks[bIdx];
      const el = blk?.elements.find((item) => item.id === elNode.dataset.canvasEl);
      if (!el) return;
      const dir = resizeHandle.dataset.resizeDir;
      const rect = blkEl.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = el.x;
      const origY = el.y;
      const origW = el.width;
      const origH = el.height ?? 30;
      const targets = buildSnapTargets(blk, blkEl, el.id, rect.height);

      const onMove = (ev) => {
        const dx = ((ev.clientX - startX) / rect.width) * 100;
        const dy = ((ev.clientY - startY) / rect.height) * 100;
        let nx = origX, ny = origY, nw = origW, nh = origH;
        const vG = [], hG = [];
        const doSnap = snapEnabled && !ev.altKey;

        if (dir.includes('e')) {
          nw = Math.max(8, Math.min(100 - origX, origW + dx));
          if (doSnap) {
            const s = findBestSnap(origX + nw, [0], targets.xTargets, SNAP_THRESHOLD);
            if (s.guidePos !== null && s.snappedPos - origX >= 8) {
              nw = Math.min(100 - origX, s.snappedPos - origX);
              vG.push(s.guidePos);
            } else {
              targets.otherWidths.forEach((ow) => {
                if (Math.abs(nw - ow) < WIDTH_SNAP_THRESHOLD && ow <= 100 - origX) nw = ow;
              });
            }
          }
        }
        if (dir.includes('w')) {
          const shift = Math.max(-origX, Math.min(origW - 8, dx));
          nx = origX + shift;
          nw = origW - shift;
          if (doSnap) {
            const s = findBestSnap(nx, [0], targets.xTargets, SNAP_THRESHOLD);
            if (s.guidePos !== null && origX + origW - s.snappedPos >= 8 && s.snappedPos >= 0) {
              nx = s.snappedPos;
              nw = origX + origW - s.snappedPos;
              vG.push(s.guidePos);
            }
          }
        }
        if (el.type === 'image') {
          if (dir.includes('s')) {
            nh = Math.max(8, Math.min(100 - origY, origH + dy));
            if (doSnap) {
              const s = findBestSnap(origY + nh, [0], targets.yTargets, SNAP_THRESHOLD);
              if (s.guidePos !== null && s.snappedPos - origY >= 8) {
                nh = Math.min(100 - origY, s.snappedPos - origY);
                hG.push(s.guidePos);
              }
            }
          }
          if (dir.includes('n')) {
            const shift = Math.max(-origY, Math.min(origH - 8, dy));
            ny = origY + shift;
            nh = origH - shift;
            if (doSnap) {
              const s = findBestSnap(ny, [0], targets.yTargets, SNAP_THRESHOLD);
              if (s.guidePos !== null && origY + origH - s.snappedPos >= 8 && s.snappedPos >= 0) {
                ny = s.snappedPos;
                nh = origY + origH - s.snappedPos;
                hG.push(s.guidePos);
              }
            }
          }
          el.height = +nh.toFixed(2);
          el.y = +ny.toFixed(2);
        }
        el.x = +nx.toFixed(2);
        el.width = +nw.toFixed(2);
        applyElStyle(elNode, el);
        updateGuides(blkEl, vG, hG);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        updateGuides(blkEl);
        renderInspector();
        sync();
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    const elNode = e.target.closest('[data-canvas-el]');
    if (elNode) {
      const elId = elNode.dataset.canvasEl;
      if (editingElId === elId) return;
      const blkEl = elNode.closest('.cms-canvas-block');
      const bIdx = Number(blkEl.dataset.blockIdx);
      const blk = blocks[bIdx];
      const el = blk?.elements.find((item) => item.id === elId);
      if (!el) return;

      e.stopPropagation();
      const changedSelection = activeBlockIdx !== bIdx || selectedElId !== elId;
      activeBlockIdx = bIdx;
      selectedElId = elId;
      editingElId = null;

      if (changedSelection) {
        stage.querySelectorAll('.cms-canvas-block').forEach((node, idx) => node.classList.toggle('is-active', idx === bIdx));
        stage.querySelectorAll('.cms-el.is-selected').forEach((node) => {
          node.classList.remove('is-selected');
          node.querySelectorAll('.cms-handle').forEach((h) => h.remove());
        });
        elNode.classList.add('is-selected');
        elNode.insertAdjacentHTML('beforeend', renderHandles(el.type));
        renderInspector();
      }

      const rect = blkEl.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = el.x;
      const origY = el.y;
      const elW = el.width;
      const elH = getElementHeightPct(blkEl, el, rect.height);
      const maxX = Math.max(0, 100 - elW);
      const maxY = el.type === 'image' ? Math.max(0, 100 - elH) : 95;
      const targets = buildSnapTargets(blk, blkEl, el.id, rect.height);
      let moved = false;

      const onMove = (ev) => {
        const dpx = ev.clientX - startX;
        const dpy = ev.clientY - startY;
        if (!moved && Math.abs(dpx) <= 1 && Math.abs(dpy) <= 1) return;
        moved = true;
        const rawX = Math.max(0, Math.min(maxX, origX + (dpx / rect.width) * 100));
        const rawY = Math.max(0, Math.min(maxY, origY + (dpy / rect.height) * 100));
        let fx = rawX, fy = rawY;
        if (snapEnabled && !ev.altKey) {
          const sx = findBestSnap(rawX, [0, elW / 2, elW], targets.xTargets, SNAP_THRESHOLD);
          const sy = findBestSnap(rawY, [0, elH / 2, elH], targets.yTargets, SNAP_THRESHOLD);
          fx = sx.snappedPos;
          fy = sy.snappedPos;
          updateGuides(blkEl, sx.guidePos !== null ? [sx.guidePos] : [], sy.guidePos !== null ? [sy.guidePos] : []);
        } else {
          updateGuides(blkEl);
        }
        el.x = Math.max(0, Math.min(maxX, +fx.toFixed(2)));
        el.y = Math.max(0, Math.min(maxY, +fy.toFixed(2)));
        applyElStyle(elNode, el);
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        updateGuides(blkEl);
        if (moved) {
          renderInspector();
          sync();
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    const blkEl = e.target.closest('.cms-canvas-block');
    if (blkEl && !e.target.closest('[data-cms-cmd]')) {
      activeBlockIdx = Number(blkEl.dataset.blockIdx);
      selectedElId = null;
      editingElId = null;
      renderAll();
    }
  });

  stage.addEventListener('dblclick', (e) => {
    const elNode = e.target.closest('[data-canvas-el]');
    if (!elNode) return;
    const blkEl = elNode.closest('.cms-canvas-block');
    const bIdx = Number(blkEl.dataset.blockIdx);
    const el = blocks[bIdx]?.elements.find((item) => item.id === elNode.dataset.canvasEl);
    if (!el || el.type === 'image') return;
    activeBlockIdx = bIdx;
    selectedElId = el.id;
    editingElId = el.id;
    renderStage();
  });

  stage.addEventListener('input', (e) => {
    const ta = e.target.closest('[data-edit-el]');
    if (!ta) return;
    const el = getActiveBlock()?.elements.find((item) => item.id === ta.dataset.editEl);
    if (!el) return;
    el.content = ta.value;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
    const sideTa = inspector.querySelector('[data-cms-el-prop="content"]');
    if (sideTa) sideTa.value = ta.value;
    sync();
  });

  stage.addEventListener('focusout', (e) => {
    if (e.target.closest('[data-edit-el]')) {
      editingElId = null;
      renderStage();
    }
  });

  // Commands from both stage HUD and right inspector
  const handleCmd = (e) => {
    const btn = e.target.closest('[data-cms-cmd]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const cmd = btn.dataset.cmsCmd;
    const bIdx = btn.dataset.blockIdx != null ? Number(btn.dataset.blockIdx) : activeBlockIdx;

    if (cmd === 'addBlock' && blocks.length < MAX_BLOCKS) {
      blocks.push(createDefaultBlock());
      activeBlockIdx = blocks.length - 1;
      selectedElId = null;
      editingElId = null;
      renderAll();
    } else if (cmd === 'selectBlock') {
      activeBlockIdx = bIdx;
      selectedElId = null;
      editingElId = null;
      renderAll();
    } else if (cmd === 'deleteBlock') {
      blocks.splice(bIdx, 1);
      activeBlockIdx = blocks.length ? Math.min(activeBlockIdx, blocks.length - 1) : 0;
      selectedElId = null;
      editingElId = null;
      renderAll();
    } else if (cmd === 'moveBlockUp' && bIdx > 0) {
      [blocks[bIdx - 1], blocks[bIdx]] = [blocks[bIdx], blocks[bIdx - 1]];
      if (activeBlockIdx === bIdx) activeBlockIdx = bIdx - 1;
      else if (activeBlockIdx === bIdx - 1) activeBlockIdx = bIdx;
      renderAll();
    } else if (cmd === 'moveBlockDown' && bIdx < blocks.length - 1) {
      [blocks[bIdx], blocks[bIdx + 1]] = [blocks[bIdx + 1], blocks[bIdx]];
      if (activeBlockIdx === bIdx) activeBlockIdx = bIdx + 1;
      else if (activeBlockIdx === bIdx + 1) activeBlockIdx = bIdx;
      renderAll();
    } else if (cmd === 'addEl') {
      addElement(btn.dataset.elType);
    } else if (cmd === 'toggleGrid') {
      showGrid = !showGrid;
      renderAll();
    } else if (cmd === 'toggleSnap') {
      snapEnabled = !snapEnabled;
      renderInspector();
    } else if (cmd === 'dupEl') {
      const blk = getActiveBlock();
      const sel = getSelectedEl();
      if (blk && sel && blk.elements.length < MAX_ELEMENTS) {
        const copy = { ...sel, id: uid('el'), x: Math.min(90, sel.x + 3), y: Math.min(90, sel.y + 3) };
        blk.elements.push(copy);
        selectedElId = copy.id;
        renderAll();
      }
    } else if (cmd === 'delEl') {
      const blk = getActiveBlock();
      if (blk && selectedElId) {
        blk.elements = blk.elements.filter((el) => el.id !== selectedElId);
        selectedElId = null;
        editingElId = null;
        renderAll();
      }
    }
  };
  stage.addEventListener('click', handleCmd);
  inspector.addEventListener('click', (e) => {
    if (e.target.closest('[data-cms-cmd]')) return handleCmd(e);
    const propBtn = e.target.closest('[data-cms-el-btn]');
    if (!propBtn) return;
    const sel = getSelectedEl();
    if (!sel) return;
    const action = propBtn.dataset.cmsElBtn;
    if (action === 'toggleBold') {
      const isBold = sel.fontWeight === '700' || sel.fontWeight === '800' || sel.fontWeight === 'bold';
      sel.fontWeight = isBold ? '400' : '800';
    } else if (action === 'toggleItalic') {
      sel.fontStyle = sel.fontStyle === 'italic' ? 'normal' : 'italic';
    } else if (action === 'textAlign') {
      sel.textAlign = propBtn.dataset.val;
    } else if (action === 'objectFit') {
      sel.objectFit = propBtn.dataset.val;
    }
    renderAll();
  });

  // Inspector input updates
  inspector.addEventListener('input', (e) => {
    const bp = e.target.dataset.cmsBlockProp;
    const blk = getActiveBlock();
    if (bp && blk) {
      if (bp === 'bg_color') {
        blk.bg_color = e.target.value;
        const txt = inspector.querySelector('[data-cms-block-prop="bg_color_text"]');
        if (txt) txt.value = e.target.value;
      } else if (bp === 'bg_color_text') {
        blk.bg_color = normalizeHex(e.target.value, blk.bg_color);
        const cp = inspector.querySelector('[data-cms-block-prop="bg_color"]');
        if (cp && /^#[0-9a-fA-F]{6}$/.test(e.target.value.trim())) cp.value = e.target.value.trim();
      } else if (bp === 'height') {
        const h = Number(e.target.value);
        if (Number.isFinite(h) && h >= 240 && h <= 2400) {
          blk.elements = rescaleElementsForHeight(blk.elements, blk.height, Math.round(h));
          blk.height = Math.round(h);
        }
      }
      renderStage();
      sync();
      return;
    }

    const ep = e.target.dataset.cmsElProp;
    const sel = getSelectedEl();
    if (ep && sel) {
      if (ep === 'color') {
        sel.color = e.target.value;
        const txt = inspector.querySelector('[data-cms-el-prop="color_text"]');
        if (txt) txt.value = e.target.value;
      } else if (ep === 'color_text') {
        sel.color = normalizeHex(e.target.value, sel.color);
        const cp = inspector.querySelector('[data-cms-el-prop="color"]');
        if (cp && /^#[0-9a-fA-F]{6}$/.test(e.target.value.trim())) cp.value = e.target.value.trim();
      } else if (ep === 'content') {
        sel.content = e.target.value;
      } else {
        const v = Number(e.target.value);
        if (Number.isFinite(v)) {
          if (ep === 'fontSize') sel.fontSize = Math.max(10, Math.min(96, v));
          else if (ep === 'borderRadius') sel.borderRadius = Math.max(0, Math.min(48, v));
          else if (ep === 'x') sel.x = Math.max(0, Math.min(100 - sel.width, v));
          else if (ep === 'y') sel.y = Math.max(0, Math.min(95, v));
          else if (ep === 'width') sel.width = Math.max(8, Math.min(100 - sel.x, v));
          else if (ep === 'height') sel.height = Math.max(8, Math.min(100 - sel.y, v));
        }
      }
      const node = stage.querySelector(`.cms-canvas-block[data-block-idx="${activeBlockIdx}"] [data-canvas-el="${CSS.escape(sel.id)}"]`);
      if (ep === 'content' && node) {
        const textDiv = node.querySelector('.cms-el-text');
        if (textDiv) textDiv.textContent = sel.content;
      } else {
        applyElStyle(node, sel);
      }
      sync();
    }
  });

  // Image upload from right inspector (new or replace)
  inspector.addEventListener('change', (e) => {
    const isNew = e.target.matches('[data-cms-new-image]');
    const isReplace = e.target.matches('[data-cms-replace-image]');
    if ((!isNew && !isReplace) || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    e.target.value = '';
    readImageFile(
      file,
      (dataUrl) => {
        fileError = '';
        if (isNew) addElement('image', { src: dataUrl });
        else {
          const sel = getSelectedEl();
          if (sel && sel.type === 'image') {
            sel.src = dataUrl;
            renderAll();
          }
        }
      },
      (msg) => {
        fileError = msg;
        renderInspector();
      },
    );
  });

  form.addEventListener('cms-reload', () => {
    blocks = normalizeBlocks(hiddenInput.value);
    activeBlockIdx = blocks.length ? 0 : -1;
    selectedElId = null;
    fileError = '';
    renderAll();
  });

  renderAll();
}

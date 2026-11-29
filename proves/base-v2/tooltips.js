const selector = [
  'button', 'a[href]', 'summary', 'select', 'textarea', 'input:not([type="hidden"])', 'audio[controls]', 'video[controls]',
  '[role="button"]', '[role="link"]', '[role="switch"]', '[role="checkbox"]', '[role="radio"]',
  '[role="slider"]', '[role="combobox"]', '[role="tab"]', '[role^="menuitem"]', '[role="option"]:not(option)',
  '[contenteditable]:not([contenteditable="false"])', '[data-of-tooltip]', '[title]',
].join(',');

const clean = value => value?.replace(/\s+/g, ' ').trim() ?? '';
const words = (value = '') => value.trim().split(/\s+/).filter(Boolean);
const references = (node, attribute) => words(node.getAttribute(attribute) ?? '')
  .map(id => clean(document.getElementById(id)?.textContent)).filter(Boolean).join(' ');

function visibleText(node) {
  return [...node.childNodes].map(child => {
    if (child.nodeType === Node.TEXT_NODE) return child.textContent;
    if (!(child instanceof HTMLElement) || child.matches('button, select, input, textarea, [hidden], [aria-hidden="true"]')) return '';
    return visibleText(child);
  }).join(' ');
}

function nameOf(node) {
  return references(node, 'aria-labelledby') || clean(node.getAttribute('aria-label')) ||
    clean([...node.labels ?? []].map(visibleText).join(' ')) ||
    clean(node.classList.contains('of-card') ? node.querySelector('.of-card-title')?.textContent : visibleText(node)) ||
    clean(node.getAttribute('placeholder')) ||
    (node.matches('input[type="button"], input[type="submit"], input[type="reset"]') ? clean(node.value) : '');
}

function textOf(node) {
  return clean(node.dataset.ofTooltip) || references(node, 'aria-describedby') || nameOf(node);
}

export function mountTooltips() {
  if (document.getElementById('of-tooltip')) return;
  const tip = document.createElement('div');
  tip.id = 'of-tooltip';
  tip.className = 'of-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.setAttribute('popover', 'manual');
  document.body.append(tip);

  let target = null;
  let pending;
  let described;

  function migrateTitle(node) {
    if (!(node instanceof HTMLElement) || !node.hasAttribute('title')) return;
    const text = clean(node.getAttribute('title'));
    if (text) {
      node.dataset.ofTooltip = text;
      if (node.matches(selector) && !nameOf(node)) node.setAttribute('aria-label', text);
    }
    node.removeAttribute('title');
  }

  function scan(node) {
    if (!(node instanceof HTMLElement)) return;
    migrateTitle(node);
    node.querySelectorAll('[title]').forEach(migrateTitle);
  }
  scan(document.body);
  new MutationObserver(records => {
    for (const change of records) {
      if (change.type === 'attributes') migrateTitle(change.target);
      else for (const node of change.addedNodes) scan(node);
    }
    if (target && !target.isConnected) close();
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });

  function close() {
    clearTimeout(pending);
    if (tip.matches(':popover-open')) tip.hidePopover();
    if (described) {
      const remaining = words(described.getAttribute('aria-describedby') ?? '').filter(id => id !== tip.id);
      if (remaining.length) described.setAttribute('aria-describedby', remaining.join(' '));
      else described.removeAttribute('aria-describedby');
      described = null;
    }
    target = null;
  }

  function position(node) {
    const anchor = node.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(tip).getPropertyValue('--of-tooltip-gap'));
    const edge = 8;
    const { offsetWidth: width, offsetHeight: height } = tip;
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    const above = anchor.bottom + gap + height + edge > viewportHeight && anchor.top > viewportHeight - anchor.bottom;
    const x = anchor.left + (anchor.width - width) / 2;
    const y = above ? anchor.top - gap - height : anchor.bottom + gap;
    tip.dataset.side = above ? 'above' : 'below';
    tip.style.left = Math.max(edge, Math.min(x, viewportWidth - width - edge)) + 'px';
    tip.style.top = Math.max(edge, Math.min(y, viewportHeight - height - edge)) + 'px';
  }

  function show(node) {
    if (!node?.isConnected || !node.getClientRects().length) { close(); return; }
    const anchor = node.getBoundingClientRect();
    if (anchor.bottom <= 0 || anchor.top >= innerHeight || anchor.right <= 0 || anchor.left >= innerWidth) { close(); return; }
    const controls = document.getElementById(node.getAttribute('aria-controls'));
    if (controls?.matches('dialog[open], :popover-open')) { close(); return; }
    const text = textOf(node);
    if (!text) { close(); return; }
    const container = node.closest('dialog[open]') ?? document.body;
    if (tip.parentElement !== container && !tip.matches(':popover-open')) container.append(tip);
    tip.textContent = text;
    tip.showPopover();
    position(node);
    const description = references(node, 'aria-describedby');
    if (text !== nameOf(node) && text !== description) {
      node.setAttribute('aria-describedby', [...words(node.getAttribute('aria-describedby') ?? ''), tip.id].join(' '));
      described = node;
    }
  }

  function schedule(node) {
    if (node === target) return;
    close();
    if (!node) return;
    migrateTitle(node);
    if (!textOf(node)) return;
    target = node;
    const delay = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--of-tooltip-delay'));
    pending = setTimeout(() => show(node), delay);
  }

  const triggerOf = node => node instanceof Element ? node.closest(selector) : null;
  const inTip = node => node instanceof Node && tip.contains(node);
  const within = (node, container) => node instanceof Node && container?.contains(node);
  document.addEventListener('pointerover', event => {
    if (event.pointerType !== 'touch' && !inTip(event.target)) schedule(triggerOf(event.target));
  });
  document.addEventListener('pointerout', event => {
    if (!target || !(within(event.target, target) || inTip(event.target))) return;
    if (within(event.relatedTarget, target) || inTip(event.relatedTarget) || target.matches(':focus-visible')) return;
    close();
  });
  document.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible')) schedule(triggerOf(event.target));
  });
  document.addEventListener('focusout', event => {
    if (within(event.target, target)) close();
  });
  document.addEventListener('pointerdown', event => { if (!inTip(event.target)) close(); }, true);
  document.addEventListener('click', event => {
    if (inTip(event.target)) return;
    close();
    const help = event.target.closest?.('[data-of-tooltip-trigger]');
    if (help) {
      target = help;
      show(help);
    }
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !target) return;
    if (tip.matches(':popover-open') && target.hasAttribute('data-of-tooltip-trigger')) {
      event.preventDefault();
      event.stopPropagation();
    }
    close();
  }, true);
  document.addEventListener('scroll', () => {
    if (!target?.matches(':focus-visible')) close();
    else if (tip.matches(':popover-open')) position(target);
  }, true);
  document.addEventListener('close', close, true);
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
}

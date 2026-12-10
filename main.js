// One script for every page. Each feature starts only if its part of the page
// is there.

initMenu();
initContactForm();


// Every page, phones: the hamburger drops the menu bands down from the top.
function initMenu() {
  const menuToggle = document.querySelector('.site-nav__toggle');
  const menu = document.getElementById('menu');

  function setMenu(open) {
    menu.classList.toggle('is-open', open);
    menu.inert = !open;
    document.documentElement.classList.toggle('is-menu-open', open);
    menuToggle.setAttribute('aria-expanded', open);
  }

  menuToggle.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));

  // Close after picking a link, on Escape, or if the screen widens past phone size.
  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenu(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) {
      setMenu(false);
      menuToggle.focus();
    }
  });

  matchMedia('(min-width: 701px)').addEventListener('change', (event) => {
    if (event.matches) setMenu(false);
  });
}


// Contact page: the form checks the fields, filters out spam and sends the enquiry.
// These browser-side checks stop honest mistakes and simple bots; whatever
// receives the form must check again, because anyone can bypass a browser.
function initContactForm() {
  const contactForm = document.getElementById('contact-form');
  if (!contactForm) return;

  const contactFields = contactForm.elements;
  const contactStatus = contactForm.querySelector('.contact__status');
  const contactSubmit = contactForm.querySelector('.contact__submit');

  const MIN_FILL_MS = 3000;          // people take longer than this to fill the form in
  const COOLDOWN_MS = 60 * 1000;     // one enquiry a minute from the same browser
  const SEND_TIMEOUT_MS = 15000;
  const COOLDOWN_KEY = 'contact-last-sent';
  const MIN_CHARS = 10;
  const formShownAt = Date.now();

  // Invisible control characters (other than line breaks) have no place here.
  const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
  const clean = (value) => value.replace(CONTROL_CHARS, '').trim();

  const checks = {
    name: (value) => (value.length >= 2 ? '' : 'Please enter your full name.'),
    email: (value) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? '' : 'Please enter a valid email address.'),
    enquiry: (value) => (value ? '' : 'Please choose a reason for your enquiry.'),
    message: (value) => {
      if (!value) return 'Please write your message.';
      if (value.length < MIN_CHARS) {
        const left = MIN_CHARS - value.length;
        return `Please write a little more, ${left} more ${left === 1 ? 'character' : 'characters'} to go.`;
      }
      return '';
    },
  };

  // Messages are only ever set with textContent, never as HTML.
  function showError(field, message) {
    document.getElementById(`${field.id}-error`).textContent = message;
    field.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function shake(field) {
    const box = field.closest('.contact__field');
    box.classList.remove('is-shaking');
    void box.offsetWidth;   // restart the animation if it's already shaking
    box.classList.add('is-shaking');
    box.addEventListener('animationend', () => box.classList.remove('is-shaking'), { once: true });
  }

  function lastSentAt() {
    try { return Number(localStorage.getItem(COOLDOWN_KEY)) || 0; } catch { return 0; }
  }

  function rememberSent() {
    try { localStorage.setItem(COOLDOWN_KEY, String(Date.now())); } catch { /* private mode */ }
  }

  async function sendToService(endpoint, data) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
        credentials: 'omit',   // never send cookies along with the enquiry
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Form service replied ${response.status}`);
    } finally {
      clearTimeout(timer);
    }
  }

  function resetForm() {
    contactForm.reset();
  }

  const thanks = initThanks(contactForm, () => { contactStatus.textContent = ''; });

  contactForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    contactStatus.textContent = '';

    const data = {
      name: clean(contactFields['name'].value),
      email: clean(contactFields['email'].value),
      enquiry: contactFields['enquiry'].value,
      message: clean(contactFields['message'].value),
    };

    // Likely a bot (trap field filled in, or submitted instantly): look like it
    // worked, but send nothing.
    if (contactFields['website'].value || Date.now() - formShownAt < MIN_FILL_MS) {
      resetForm();
      contactStatus.textContent = 'Thanks! Your message has been sent.';
      return;
    }

    const invalid = [];
    for (const [name, check] of Object.entries(checks)) {
      const problem = check(data[name]);
      showError(contactFields[name], problem);
      if (problem) invalid.push(contactFields[name]);
    }
    if (invalid.length) {
      invalid.forEach(shake);
      // The reason list is shown as a custom dropdown; focus that instead.
      const first = invalid[0];
      (first.hidden ? document.getElementById(`${first.id}-button`) : first).focus();
      contactStatus.textContent = invalid.length === 1
        ? 'Almost there. Please fix the highlighted field.'
        : 'Almost there. Please fix the highlighted fields.';
      return;
    }

    if (Date.now() - lastSentAt() < COOLDOWN_MS) {
      contactStatus.textContent = 'Thanks, your last message is on its way. Please wait a minute before sending another.';
      return;
    }

    // Only accept one of the listed enquiry types.
    const options = [...contactFields['enquiry'].options].map((option) => option.value);
    if (!options.includes(data.enquiry)) data.enquiry = 'Something else';

    const endpoint = contactForm.dataset.endpoint;
    contactSubmit.disabled = true;
    contactStatus.textContent = 'Sending…';
    try {
      if (!endpoint.startsWith('https://')) throw new Error('No form service set');
      await sendToService(endpoint, data);
      contactStatus.textContent = 'Thanks! Your message has been sent. Chanelle will be in touch soon.';
      rememberSent();
      resetForm();
      thanks.show();
    } catch {
      contactStatus.textContent = `Sorry, something went wrong. Please try again, or email ${contactForm.dataset.email}.`;
    } finally {
      contactSubmit.disabled = false;
    }
  });

  // Errors clear as soon as they're fixed.
  contactForm.addEventListener('input', (event) => {
    const field = event.target;
    if (!checks[field.name]) return;
    if (field.getAttribute('aria-invalid') === 'true') {
      showError(field, checks[field.name](clean(field.value)));
    }
  });

  // Leaving a field that's been started but isn't right yet shows what to fix,
  // before they reach the button.
  contactForm.addEventListener('focusout', (event) => {
    const field = event.target;
    if (checks[field.name] && field.value.trim()) {
      showError(field, checks[field.name](clean(field.value)));
    }
  });

  enhanceSelect(contactFields['enquiry']);

  // Picking a reason clears its error straight away.
  contactFields['enquiry'].addEventListener('change', () => {
    if (contactFields['enquiry'].getAttribute('aria-invalid') === 'true') {
      showError(contactFields['enquiry'], checks.enquiry(contactFields['enquiry'].value));
    }
  });

  // Links like contact.html?enquiry=speaking pre-select the enquiry type.
  const ENQUIRY_LINKS = {
    speaking: 'Speaking',
    workshops: 'Workshops',
    hosting: 'MC & event hosting',
    brand: 'Brand partnership',
    ugc: 'UGC content',
    advocacy: 'Disability advocacy',
    media: 'Media opportunity',
  };
  const fromLink = ENQUIRY_LINKS[new URLSearchParams(location.search).get('enquiry')];
  if (fromLink) {
    contactFields['enquiry'].value = fromLink;
    contactFields['enquiry'].dispatchEvent(new Event('change'));
  }
}


// Contact page: once an enquiry is sent, a thank you fills the screen. After a
// few seconds (or a click or key press) it lifts away, leaving the visitor at
// the top of the page with a fresh form. The look and motion are in style.css.
function initThanks(contactForm, onReset) {
  const thanks = document.getElementById('thanks');
  if (!thanks) return { show() {} };

  const SHOW_MS = 5000;    // how long it stays up
  const LEAVE_MS = 1000;   // the layers lifting away
  let timer = 0;

  // THANK YOU rises a letter at a time.
  const title = thanks.querySelector('.thanks__title');
  const letters = title.querySelector('span');
  let index = 0;
  letters.replaceChildren(...[...letters.textContent].map((char) => {
    if (char === ' ') return document.createTextNode(' ');
    const letter = document.createElement('span');
    letter.textContent = char;
    letter.style.setProperty('--i', index++);
    return letter;
  }));

  // Champagne bubbles, each with its own size, speed and path.
  const bubbles = thanks.querySelector('.thanks__bubbles');
  for (let i = 0; i < 16; i++) {
    const bubble = document.createElement('span');
    const size = 8 + Math.random() * 26;
    bubble.style.cssText = [
      `--x: ${(Math.random() * 96).toFixed(1)}%`,
      `--size: ${size.toFixed(0)}px`,
      `--time: ${(3 + Math.random() * 3).toFixed(2)}s`,
      `--delay: ${(1.2 + Math.random() * 3).toFixed(2)}s`,
      `--rise: ${(40 + Math.random() * 30).toFixed(0)}svh`,
      `--drift: ${((Math.random() - 0.5) * 60).toFixed(0)}px`,
    ].join(';');
    bubbles.append(bubble);
  }

  // Fetch the photo once they start on the form, so it's ready in time.
  const photo = thanks.querySelector('img');
  contactForm.addEventListener('focusin', () => { photo.loading = 'eager'; }, { once: true });

  thanks.style.setProperty('--thanks-ms', `${SHOW_MS}ms`);
  thanks.addEventListener('click', hide);

  function show() {
    clearTimeout(timer);
    thanks.classList.remove('is-leaving');
    thanks.hidden = false;
    thanks.classList.add('is-open');
    document.documentElement.classList.add('is-thanks-open');
    title.focus({ preventScroll: true });
    document.addEventListener('keydown', hide);
    timer = setTimeout(hide, SHOW_MS);
  }

  function hide() {
    if (!thanks.classList.contains('is-open') || thanks.classList.contains('is-leaving')) return;
    clearTimeout(timer);
    document.removeEventListener('keydown', hide);
    window.scrollTo({ top: 0, behavior: 'instant' });   // the page underneath is already back at the top
    onReset();
    thanks.classList.add('is-leaving');
    timer = setTimeout(() => {
      thanks.hidden = true;
      thanks.classList.remove('is-open', 'is-leaving');
      document.documentElement.classList.remove('is-thanks-open');
      document.activeElement?.blur();
    }, LEAVE_MS);
  }

  return { show };
}


// Custom dropdown: replaces the browser's own <select> list (which can't be
// styled in most browsers or on phones) with one that matches the site. It
// follows the ARIA "select-only combobox" pattern, so it works by keyboard and
// with screen readers, and keeps the real <select> (now hidden) in sync, so
// the form reads its value exactly as before.

function enhanceSelect(select) {
  const label = document.querySelector(`label[for="${select.id}"]`);
  const options = [...select.options];
  label.id ||= `${select.id}-label`;

  const wrapper = document.createElement('div');
  wrapper.className = 'select';

  // A focusable element with role="combobox" rather than a <button>: Safari
  // leaves buttons out of the Tab order by default, but not this.
  const button = document.createElement('div');
  button.tabIndex = 0;
  button.id = `${select.id}-button`;
  button.className = 'select__button';
  button.setAttribute('role', 'combobox');
  button.setAttribute('aria-labelledby', label.id);
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', `${select.id}-list`);

  const list = document.createElement('ul');
  list.id = `${select.id}-list`;
  list.className = 'select__list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-labelledby', label.id);
  list.hidden = true;

  // A disabled option with no value (e.g. "Please choose an option") is only
  // shown on the button until a choice is made; it isn't in the list.
  const isPlaceholder = (option) => option.disabled && option.value === '';
  const choices = options.map((option, i) => ({ option, i })).filter(({ option }) => !isPlaceholder(option));
  const items = choices.map(({ option, i }) => {
    const item = document.createElement('li');
    item.id = `${select.id}-option-${i}`;
    item.className = 'select__option';
    item.setAttribute('role', 'option');
    item.textContent = option.textContent;
    item.dataset.index = String(i);
    list.append(item);
    return item;
  });
  const itemFor = (optionIndex) => Math.max(0, items.findIndex((item) => Number(item.dataset.index) === optionIndex));

  let active = 0;
  const isOpen = () => !list.hidden;

  // Show the <select>'s current choice on the button and in the list.
  function sync() {
    button.textContent = options[select.selectedIndex].textContent;
    button.classList.toggle('is-placeholder', isPlaceholder(options[select.selectedIndex]));
    items.forEach((item) => item.setAttribute('aria-selected', String(Number(item.dataset.index) === select.selectedIndex)));
  }

  function setActive(index) {
    active = Math.max(0, Math.min(index, items.length - 1));
    items.forEach((item, i) => item.classList.toggle('is-active', i === active));
    button.setAttribute('aria-activedescendant', items[active].id);
  }

  function open() {
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    setActive(itemFor(select.selectedIndex));
  }

  function close() {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-activedescendant');
  }

  function choose(itemIndex) {
    const index = Number(items[itemIndex].dataset.index);
    if (select.selectedIndex !== index) {
      select.selectedIndex = index;
      select.dispatchEvent(new Event('change'));
    }
    close();
  }

  // Jump to the next option starting with a typed letter.
  function typeAhead(key) {
    const letter = key.toLowerCase();
    for (let step = 1; step <= items.length; step++) {
      const i = (active + step) % items.length;
      if (items[i].textContent.toLowerCase().startsWith(letter)) return setActive(i);
    }
  }

  button.addEventListener('click', () => (isOpen() ? close() : open()));

  button.addEventListener('keydown', (event) => {
    const { key } = event;
    if (!isOpen()) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) {
        event.preventDefault();
        open();
      } else if (key.length === 1 && key !== ' ') {
        open();
        typeAhead(key);
      }
      return;
    }
    if (key === 'ArrowDown') { event.preventDefault(); setActive(active + 1); }
    else if (key === 'ArrowUp') { event.preventDefault(); setActive(active - 1); }
    else if (key === 'Home') { event.preventDefault(); setActive(0); }
    else if (key === 'End') { event.preventDefault(); setActive(items.length - 1); }
    else if (key === 'Enter' || key === ' ') { event.preventDefault(); choose(active); }
    else if (key === 'Escape') { event.preventDefault(); close(); }
    else if (key === 'Tab') { choose(active); }
    else if (key.length === 1) { typeAhead(key); }
  });

  items.forEach((item, i) => {
    item.addEventListener('pointerenter', () => setActive(i));
    item.addEventListener('click', () => {
      choose(i);
      button.focus();
    });
  });

  // Keep focus on the button while picking with the mouse; close when
  // focus or a tap goes anywhere else.
  list.addEventListener('mousedown', (event) => event.preventDefault());
  wrapper.addEventListener('focusout', (event) => {
    if (!wrapper.contains(event.relatedTarget)) close();
  });
  document.addEventListener('pointerdown', (event) => {
    if (isOpen() && !wrapper.contains(event.target)) close();
  });

  select.addEventListener('change', sync);
  select.form.addEventListener('reset', () => setTimeout(sync));

  // The label now names the dropdown; clicking it focuses it, as for a field.
  label.htmlFor = '';
  label.addEventListener('click', () => button.focus());
  wrapper.append(button, list);
  select.after(wrapper);
  select.hidden = true;   // still part of the form, just not shown
  sync();
}

/* Open a dropdown when a link points straight to it (for example
   what-i-do.html#mc-event-hosting), so visitors land on the right part. */
(() => {
  const openFromHash = () => {
    if (!location.hash) return;
    let target;
    try { target = document.querySelector(location.hash); } catch (e) { return; }
    const details = target && (target.tagName === 'DETAILS' ? target : target.closest('details'));
    if (details && !details.open) {
      details.open = true;
      details.scrollIntoView({ block: 'start' });
    }
  };
  openFromHash();
  window.addEventListener('hashchange', openFromHash);
})();

/* Home: size Chanelle's name so its widest line fills the same share of the
   width as before, whatever the typeface's letter widths. On computers
   (900px and wider) it fills nearly the whole width. */
(() => {
  const name = document.querySelector('.hero__name');
  const stage = name && name.closest('.hero__stage');
  if (!name || !stage) return;
  const fit = () => {
    stage.style.removeProperty('--hero-name-size');
    const base = parseFloat(getComputedStyle(name).fontSize);
    // Measure the words themselves, line by line, and take the widest line.
    const lines = new Map();
    name.querySelectorAll('span').forEach((span) => {
      const range = document.createRange();
      range.selectNodeContents(span);
      const r = range.getBoundingClientRect();
      const key = Math.round(r.top / 4);
      const line = lines.get(key) || { left: Infinity, right: -Infinity };
      line.left = Math.min(line.left, r.left);
      line.right = Math.max(line.right, r.right);
      lines.set(key, line);
    });
    let lineWidth = 0;
    lines.forEach((l) => { lineWidth = Math.max(lineWidth, l.right - l.left); });
    const pad = getComputedStyle(stage);
    const available = stage.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
    if (!base || !lineWidth || !available) return;
    stage.style.setProperty('--hero-name-size', (base * (available * (window.matchMedia('(min-width: 900px)').matches ? 0.97 : 0.83)) / lineWidth).toFixed(2) + 'px');
  };
  fit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  let frame;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
})();

/* Every drop-down box gets a Close button at the bottom, so visitors don't
   have to scroll back up to close it. */
(() => {
  document.querySelectorAll('details.panel').forEach((panel) => {
    const body = panel.querySelector('.panel__body');
    const summary = panel.querySelector('summary');
    if (!body || !summary || body.querySelector('.panel__close')) return;
    const title = (panel.querySelector('.panel__title') || summary).textContent.trim();
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'panel__close';
    close.setAttribute('aria-label', 'Close ' + title);
    close.innerHTML = 'Close <span aria-hidden="true">✕</span>';
    close.addEventListener('click', () => {
      panel.open = false;
      const top = summary.getBoundingClientRect().top;
      if (top < 0) summary.scrollIntoView({ block: 'start' });
      summary.focus();
    });
    body.appendChild(close);
  });
})();

/* Topics tiles and Audience circles: tapping one shows its description in a
   panel that opens just below that row. The tiles themselves never move, and
   tapping another tile swaps the description. Close hides it again. */
(() => {
  document.querySelectorAll('.tiles, .bubbles').forEach((grid) => {
    const items = [...grid.querySelectorAll(':scope > details.panel')];
    if (!items.length) return;
    const detail = document.createElement('div');
    detail.className = 'tiles__detail';
    detail.id = (grid.closest('section') || grid).getAttribute('aria-labelledby') + '-detail';
    detail.setAttribute('role', 'region');
    detail.hidden = true;
    let active = null;

    const place = () => {
      if (!active) return;
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length || 1;
      const idx = items.indexOf(active);
      const rowEnd = Math.min(items.length - 1, Math.floor(idx / cols) * cols + cols - 1);
      items[rowEnd].after(detail);
    };

    const close = (focusTile) => {
      if (!active) return;
      const was = active;
      was.classList.remove('is-active');
      was.querySelector('summary').setAttribute('aria-expanded', 'false');
      active = null;
      detail.hidden = true;
      if (focusTile) was.querySelector('summary').focus();
    };

    const open = (item) => {
      if (active === item) { close(true); return; }
      if (active) {
        active.classList.remove('is-active');
        active.querySelector('summary').setAttribute('aria-expanded', 'false');
      }
      active = item;
      item.classList.add('is-active');
      item.querySelector('summary').setAttribute('aria-expanded', 'true');
      const title = item.querySelector('.panel__title').textContent.trim();
      const text = item.querySelector('.panel__intro');
      detail.innerHTML = '';
      const h = document.createElement('p');
      h.className = 'tiles__detail-title';
      h.textContent = title;
      detail.setAttribute('aria-label', title);
      detail.append(h);
      if (text) detail.append(text.cloneNode(true));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'panel__close';
      btn.setAttribute('aria-label', 'Close ' + title);
      btn.innerHTML = 'Close <span aria-hidden="true">✕</span>';
      btn.addEventListener('click', () => close(true));
      detail.append(btn);
      detail.hidden = false;
      place();
    };

    items.forEach((item) => {
      const summary = item.querySelector('summary');
      summary.setAttribute('aria-expanded', 'false');
      summary.setAttribute('aria-controls', detail.id);
      summary.addEventListener('click', (e) => { e.preventDefault(); open(item); });
      // A link straight to a tile (for example #topic-mindset) shows it too.
      item.addEventListener('toggle', () => { if (item.open) { item.open = false; if (active !== item) open(item); } });
    });

    let frame;
    window.addEventListener('resize', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); });
  });
})();

import { LOOKS, PRODUCT_MAP, SECTION_SUFFIX } from './catalog';
import { formatMoney } from './bag-logic';

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderRunwayMarkup(): string {
  const modelsHtml = LOOKS.map(
    (look) => `
      <div class="rw__model" data-rw-model data-index="${look.index}" aria-hidden="true">
        <span class="rw__shadow"></span>
        <div class="rw__figure" style="--rw-ar: 0.5625">
          <div class="rw__art">
            <img
              src="${esc(look.modelSrc640)}"
              srcset="${esc(look.modelSrc640)} 640w, ${esc(look.modelSrc1080)} 1080w"
              sizes="(min-width: 1800px) 540px, (min-width: 750px) 420px, 320px"
              loading="eager"
              decoding="async"
              width="1100"
              height="1956"
              draggable="false"
              data-model-image
              alt="${esc(look.name)}"
            />
            <button
              class="rw__hit"
              type="button"
              data-rw-go="${look.index}"
              aria-label="Look ${look.index + 1}: ${esc(look.name)}"
              tabindex="-1"
            ></button>
          </div>
        </div>
      </div>`,
  ).join('');

  const heroesHtml = LOOKS.map((look) => {
    const pinsHtml = look.pins
      .map((pin) => {
        const product = PRODUCT_MAP[pin.productId];
        return `
          <button
            class="rw__pin"
            type="button"
            data-rw-pin="${pin.n}"
            data-product-id="${esc(pin.productId)}"
            data-tip="${esc(product.name)}"
            style="left:${pin.left}; top:${pin.top}; --pi:${pin.n}"
            aria-label="${pin.n}: ${esc(product.name)}"
            tabindex="-1"
          >
            <span class="rw__pin-dot">${pin.n}</span>
          </button>`;
      })
      .join('');

    return `
      <div
        class="rw__hero${look.index === 0 ? ' is-on' : ''}"
        data-rw-hero
        data-index="${look.index}"
        data-name="${esc(look.name)}"
        data-label="Look ${look.index + 1}: ${esc(look.name)}"
        data-probe="${esc(look.modelSrc640)}"
      >
        <div class="rw__morph">
          <span class="rw__shadow"></span>
          <div class="rw__figure" style="--rw-ar: 0.5625">
            <div class="rw__art">
              <img
                src="${esc(look.modelSrc640)}"
                srcset="${esc(look.modelSrc640)} 640w, ${esc(look.modelSrc1080)} 1080w"
                sizes="(min-width: 1800px) 540px, (min-width: 750px) 420px, 320px"
                loading="eager"
                decoding="async"
                width="1100"
                height="1956"
                draggable="false"
                data-model-image
                alt="${esc(look.name)}"
              />
              <button
                class="rw__zoom"
                type="button"
                data-rw-zoom
                aria-label="View look: ${esc(look.name)}"
                tabindex="${look.index === 0 ? '0' : '-1'}"
              ></button>
              <div class="rw__pins">${pinsHtml}</div>
            </div>
          </div>
        </div>
      </div>`;
  }).join('');

  const ticksHtml = LOOKS.map(
    (look) => `
      <button
        class="rw__tick"
        type="button"
        data-rw-tick="${look.index}"
        aria-current="${look.index === 0 ? 'true' : 'false'}"
        aria-label="Look ${look.index + 1}: ${esc(look.name)}"
      >
        <span class="rw__tick-bar"></span>
        <span class="rw__tick-label">${look.num}<span class="rw__tick-name">&nbsp;&nbsp;${esc(look.name)}</span></span>
      </button>`,
  ).join('');

  const panelsHtml = LOOKS.map((look) => {
    const itemsHtml = look.pieces
      .map((piece) => {
        const product = PRODUCT_MAP[piece.productId];
        const pickerId = `Picker-${SECTION_SUFFIX}-look_${look.key}-${piece.n}`;
        const radioName = `Opt-${SECTION_SUFFIX}-look_${look.key}-${piece.n}-1`;
        const variantsJson = JSON.stringify(product.variants);
        const pillsHtml = product.sizes
          .map(
            (size, idx) => `
              <label class="rw__pill">
                <input
                  type="radio"
                  name="${esc(radioName)}"
                  value="${esc(size)}"
                  data-rw-option="0"
                  ${idx === 0 ? 'checked' : ''}
                />
                <span class="rw__pill-label">${esc(size)}</span>
              </label>`,
          )
          .join('');

        return `
          <li
            class="rw__item"
            data-rw-card="${piece.n}"
            data-product-id="${esc(piece.productId)}"
            style="--i:${piece.n}"
            data-title="${esc(product.name)}"
          >
            ${piece.tag ? `<span class="rw__tag"><span class="rw__tag-text">${esc(piece.tag)}</span></span>` : ''}
            <a
              class="rw__media"
              href="${esc(product.url)}"
              target="_blank"
              rel="noopener noreferrer"
              tabindex="-1"
              aria-hidden="true"
            >
              <img
                src="${esc(product.image)}"
                width="${product.thumbWidth}"
                height="${product.thumbHeight}"
                loading="lazy"
                decoding="async"
                alt=""
              />
              <span class="rw__num">${piece.n}</span>
            </a>
            <div class="rw__info">
              <span class="rw__type">${esc(product.vendor)}</span>
              <a
                class="rw__name"
                href="${esc(product.url)}"
                target="_blank"
                rel="noopener noreferrer"
              >${esc(product.name)}</a>
              <span class="rw__price"><span>${formatMoney(product.price)}</span></span>
            </div>
            <button
              class="rw__add"
              type="button"
              data-rw-add
              aria-expanded="false"
              aria-controls="${esc(pickerId)}"
              aria-label="Add to bag: ${esc(product.name)}"
              data-added-label="Added to bag: ${esc(product.name)}"
            >
              <svg class="rw__add-plus" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
                <path d="M12 4v16M4 12h16" />
              </svg>
              <svg class="rw__add-check" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M4.5 12.5l5 5L19.5 7" />
              </svg>
              <svg class="rw__add-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M12 3a9 9 0 1 1-9 9" />
              </svg>
            </button>
            <div class="rw__picker" id="${esc(pickerId)}" data-rw-picker hidden>
              <div class="rw__picker-head">
                <div class="rw__picker-thumb">
                  <img
                    src="${esc(product.image)}"
                    width="${product.sheetWidth}"
                    height="${product.sheetHeight}"
                    loading="lazy"
                    decoding="async"
                    alt=""
                  />
                </div>
                <div class="rw__picker-meta">
                  <span class="rw__picker-title">${esc(product.name)}</span>
                  <span class="rw__picker-price">${formatMoney(product.price)}</span>
                </div>
                <button class="rw__picker-close" type="button" data-rw-pick-close aria-label="Close size picker">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                    <path d="M5 5l14 14M19 5L5 19" />
                  </svg>
                </button>
              </div>
              <fieldset class="rw__opt">
                <legend class="rw__opt-name">${esc(product.optionLegend)}</legend>
                <div class="rw__opt-vals">${pillsHtml}</div>
              </fieldset>
              <button class="rw__confirm" type="button" data-rw-confirm>
                <span data-rw-confirm-label data-add="Add to bag">Add to bag</span>
                <span class="rw__sr"> — ${esc(product.name)}</span>
              </button>
              <script type="application/json" data-rw-variants>${variantsJson}</script>
            </div>
          </li>`;
      })
      .join('');

    return `
      <div
        class="rw__look-panel${look.index === 0 ? ' is-in' : ''}"
        data-rw-panel="${look.index}"
        ${look.index === 0 ? '' : 'hidden'}
      >
        <div class="rw__mhead">
          <span class="rw__mhead-title">${esc(look.name)}</span>
          <span class="rw__label">${esc(look.piecesLabel)}</span>
        </div>
        <ul class="rw__items" role="list">${itemsHtml}</ul>
        <div class="rw__bundle has-rule">
          <p class="rw__msg" data-rw-msg role="status" aria-live="polite"></p>
          <div class="rw__bundle-row">
            <div class="rw__bundle-copy">
              <span class="rw__bundle-title">Complete the look</span>
              <span class="rw__bundle-note">Bundle all 3 and save 10%</span>
            </div>
            <div class="rw__bundle-price">
              <s>${look.bundleOriginal}</s>
              <strong>${look.bundlePrice}</strong>
            </div>
          </div>
          <button class="rw__cta" type="button" data-rw-all>
            <span class="rw__cta-add">Add full look to bag</span>
            <span class="rw__cta-m">Add full look — ${look.bundlePrice}</span>
            <span class="rw__cta-done">Full look in your bag</span>
            <svg class="rw__cta-arrow" width="22" height="12" viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M1 7h24M19 1l6 6-6 6" />
            </svg>
            <svg class="rw__cta-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M12 3a9 9 0 1 1-9 9" />
            </svg>
          </button>
        </div>
        <template data-rw-pieces-text>${esc(look.piecesLabel)}</template>
      </div>`;
  }).join('');

  return `
    <div class="rw__sticky">
      <div class="rw__grid">
        <div class="rw__left">
          <div class="rw__head">
            <div class="rw__intro">
              <h2 class="rw__title">Huraira Shop.</h2>
              <p class="rw__sub">Six looks, styled head to toe. Dhaka, Bangladesh · Nationwide delivery.</p>
            </div>
            <span class="rw__sr" aria-live="polite" aria-atomic="true" data-rw-live></span>
          </div>

          <div
            class="rw__stage"
            data-rw-stage
            tabindex="0"
            role="region"
            aria-roledescription="carousel"
            aria-label="Huraira Shop runway — use arrow keys or swipe to change look"
          >
            <div class="rw__actors" data-rw-actors>${modelsHtml}</div>
            <div class="rw__heroes" data-rw-heroes>${heroesHtml}</div>
            <span class="rw__sweep" aria-hidden="true"></span>
            <span class="rw__cursor" data-rw-cursor aria-hidden="true">
              <span class="rw__cursor-in">
                <span class="rw__cursor-label rw__cursor-drag">Drag</span>
                <span class="rw__cursor-label rw__cursor-view">View</span>
              </span>
            </span>
            <span class="rw__walk" aria-hidden="true"><span class="rw__walk-line"></span></span>
          </div>

          <div class="rw__controls">
            <button class="rw__icon" type="button" data-rw-prev aria-label="Previous look">
              <svg width="26" height="14" viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M25 7H1M7 1L1 7l6 6" />
              </svg>
            </button>
            <div class="rw__ticks">${ticksHtml}</div>
            <button class="rw__icon rw__auto" type="button" data-rw-auto aria-pressed="false" aria-label="Autoplay">
              <svg class="rw__auto-play" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 4.5v15l12.5-7.5z" />
              </svg>
              <svg class="rw__auto-pause" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6.5 4.5h3.5v15H6.5zM14 4.5h3.5v15H14z" />
              </svg>
            </button>
            <button class="rw__icon" type="button" data-rw-next aria-label="Next look">
              <svg width="26" height="14" viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M1 7h24M19 1l6 6-6 6" />
              </svg>
            </button>
          </div>

          <div class="rw__lb" data-rw-lb data-word="Look" role="region" aria-label="View look" aria-hidden="true">
            <div class="rw__lb-stage" data-rw-lb-stage></div>
            <div class="rw__lb-top">
              <p class="rw__lb-cap">
                <span class="rw__lb-kicker" data-rw-lb-kicker></span>
                <span class="rw__lb-name" data-rw-lb-name></span>
              </p>
              <button class="rw__lb-close" type="button" data-rw-zoom-close aria-label="Close">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M5 5l14 14M19 5L5 19" />
                </svg>
              </button>
            </div>
            <p class="rw__lb-hint">Tap a dot to shop the piece</p>
          </div>
        </div>

        <aside class="rw__panel has-rule" aria-label="In this look">
          <div class="rw__panel-inner">
            <div class="rw__panel-head">
              <h3 class="rw__panel-title">In this look</h3>
              <span class="rw__label" data-rw-pieces>3 pieces</span>
            </div>
            ${panelsHtml}
          </div>
        </aside>
      </div>
    </div>`;
}

export function patchRunwayProducts(): void {
  document.querySelectorAll<HTMLElement>('.rw__pin[data-product-id]').forEach((pin) => {
    const pid = pin.getAttribute('data-product-id');
    if (!pid) return;
    const p = PRODUCT_MAP[pid];
    if (!p) return;
    pin.setAttribute('data-tip', p.name);
    const n = pin.getAttribute('data-rw-pin') || '';
    pin.setAttribute('aria-label', `${n}: ${p.name}`);
  });

  document.querySelectorAll<HTMLElement>('.rw__item[data-product-id]').forEach((card) => {
    const pid = card.getAttribute('data-product-id');
    if (!pid) return;
    const p = PRODUCT_MAP[pid];
    if (!p) return;
    card.setAttribute('data-title', p.name);
    const typeEl = card.querySelector('.rw__type');
    if (typeEl) typeEl.textContent = p.vendor;
    const nameEl = card.querySelector('.rw__name');
    if (nameEl) nameEl.textContent = p.name;
    const priceEl = card.querySelector('.rw__price span');
    if (priceEl) priceEl.textContent = formatMoney(p.price);
    const pickerTitle = card.querySelector('.rw__picker-title');
    if (pickerTitle) pickerTitle.textContent = p.name;
    const pickerPrice = card.querySelector('.rw__picker-price');
    if (pickerPrice) pickerPrice.textContent = formatMoney(p.price);
    const addBtn = card.querySelector('.rw__add');
    if (addBtn) {
      addBtn.setAttribute('aria-label', `Add to bag: ${p.name}`);
      addBtn.setAttribute('data-added-label', `Added to bag: ${p.name}`);
    }
    const variantsScript = card.querySelector('script[data-rw-variants]');
    if (variantsScript) {
      variantsScript.textContent = JSON.stringify(p.variants);
    }
  });

  LOOKS.forEach((look) => {
    const panel = document.querySelector(`.rw__look-panel[data-rw-panel="${look.index}"]`);
    if (!panel) return;
    const orig = look.pieces.reduce((sum, pc) => sum + (PRODUCT_MAP[pc.productId]?.price ?? 0), 0);
    const discounted = Math.round(orig * 0.9);
    const sEl = panel.querySelector('.rw__bundle-price s');
    if (sEl) sEl.textContent = formatMoney(orig);
    const strongEl = panel.querySelector('.rw__bundle-price strong');
    if (strongEl) strongEl.textContent = formatMoney(discounted);
    const ctaM = panel.querySelector('.rw__cta-m');
    if (ctaM) ctaM.textContent = `Add full look — ${formatMoney(discounted)}`;
  });
}

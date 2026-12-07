(function () {
  "use strict";

  const {
    INDIAN_STATES,
    STATE_BY_CODE,
    extractStateCodeFromGSTIN,
    formatINR,
    numberToIndianWords,
    escapeHTML,
    todayISO,
    addDaysISO,
    formatDateIN,
    uid
  } = window.AppUtils;

  const {
    DEFAULT_CATALOG,
    DEFAULT_TERMS,
    loadCompany,
    saveCompany,
    loadCatalog,
    saveCatalog,
    loadHistory,
    saveHistory,
    getNextQuoteNumber,
    bumpQuoteCounterFromNumber
  } = window.AppData;

  const state = {
    company: loadCompany(),
    catalog: loadCatalog(),
    history: loadHistory(),
    quote: null
  };

  function createEmptyItem(fromCatalog = null) {
    if (fromCatalog) {
      return {
        rowId: uid("row"),
        catalogId: fromCatalog.id || "",
        name: fromCatalog.name || "",
        description: fromCatalog.description || "",
        hsn: fromCatalog.hsn || "95069190",
        qty: 1,
        rate: Number(fromCatalog.rate) || 0,
        discountPct: 0,
        gstPct: fromCatalog.gst !== undefined ? Number(fromCatalog.gst) : 18
      };
    }
    return {
      rowId: uid("row"),
      catalogId: "",
      name: "",
      description: "",
      hsn: "95069190",
      qty: 1,
      rate: 0,
      discountPct: 0,
      gstPct: 18
    };
  }

  function createFreshQuote() {
    const firstProduct = state.catalog[0] || null;
    const companyState = extractStateCodeFromGSTIN(state.company.gstin) || state.company.stateCode || "27";
    return {
      id: null,
      quoteNumber: getNextQuoteNumber(state.history),
      date: todayISO(),
      validityDays: 15,
      customer: {
        name: "",
        company: "",
        phone: "",
        gstin: "",
        stateCode: companyState,
        address: ""
      },
      items: [createEmptyItem(firstProduct)],
      charges: {
        transport: 0,
        installation: 0,
        extraGstPct: 18
      },
      terms: { ...DEFAULT_TERMS }
    };
  }

  // Calculations
  function computeLine(item) {
    const qty = Math.max(0, Number(item.qty) || 0);
    const rate = Math.max(0, Number(item.rate) || 0);
    const discountPct = Math.min(100, Math.max(0, Number(item.discountPct) || 0));
    const gstPct = Math.max(0, Number(item.gstPct) || 0);

    const gross = qty * rate;
    const discountAmt = gross * (discountPct / 100);
    const taxable = gross - discountAmt;
    const gstAmt = taxable * (gstPct / 100);
    const total = taxable + gstAmt;

    return { qty, rate, discountPct, gstPct, gross, discountAmt, taxable, gstAmt, total };
  }

  function calculateTotals(quote, company) {
    let grossSubtotal = 0;
    let totalDiscount = 0;
    let itemsTaxable = 0;
    let itemsGst = 0;

    const lineResults = quote.items.map((item) => {
      const calc = computeLine(item);
      grossSubtotal += calc.gross;
      totalDiscount += calc.discountAmt;
      itemsTaxable += calc.taxable;
      itemsGst += calc.gstAmt;
      return calc;
    });

    const transport = Math.max(0, Number(quote.charges.transport) || 0);
    const installation = Math.max(0, Number(quote.charges.installation) || 0);
    const extraGstPct = Math.max(0, Number(quote.charges.extraGstPct) || 0);
    const extraSubtotal = transport + installation;
    const extraGst = extraSubtotal * (extraGstPct / 100);

    const totalTaxable = itemsTaxable + extraSubtotal;
    const totalGst = itemsGst + extraGst;

    const companyState = extractStateCodeFromGSTIN(company.gstin) || company.stateCode || "27";
    const customerState = extractStateCodeFromGSTIN(quote.customer.gstin) || quote.customer.stateCode || companyState;
    const isSameState = companyState === customerState;

    const cgst = isSameState ? totalGst / 2 : 0;
    const sgst = isSameState ? totalGst / 2 : 0;
    const igst = isSameState ? 0 : totalGst;

    const grandTotal = totalTaxable + totalGst;

    return {
      lineResults,
      grossSubtotal,
      totalDiscount,
      itemsTaxable,
      transport,
      installation,
      extraGstPct,
      extraGst,
      totalTaxable,
      totalGst,
      cgst,
      sgst,
      igst,
      isSameState,
      companyState,
      customerState,
      grandTotal,
      amountInWords: numberToIndianWords(grandTotal)
    };
  }

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function showToast(message, type = "success") {
    const container = $("toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  function populateStateSelect(selectEl, selectedCode) {
    selectEl.innerHTML = INDIAN_STATES.map(
      (s) => `<option value="${s.code}">${s.code} - ${escapeHTML(s.name)}</option>`
    ).join("");
    selectEl.value = STATE_BY_CODE[selectedCode] ? selectedCode : "27";
  }

  function updateBadges() {
    $("catalog-count-badge").textContent = String(state.catalog.length);
    $("history-count-badge").textContent = String(state.history.length);
  }

  function updateTaxModePill(calc) {
    const pill = $("tax-mode-pill");
    const stateName = STATE_BY_CODE[calc.customerState] || "Same State";
    if (calc.isSameState) {
      pill.textContent = `Intra-State (${stateName}): CGST + SGST`;
      pill.className = "tax-mode-pill intrastate";
    } else {
      pill.textContent = `Inter-State (${stateName}): IGST`;
      pill.className = "tax-mode-pill interstate";
    }
  }

  function updateEditingStatusPill() {
    const pill = $("editing-status-pill");
    if (state.quote.id) {
      pill.textContent = "Saved in History";
      pill.className = "status-pill saved";
    } else {
      pill.textContent = "New Draft";
      pill.className = "status-pill";
    }
  }

  // Render Items Edit Table
  function buildCatalogOptions(selectedId) {
    const opts = ['<option value="">-- Select product from catalog --</option>'];
    for (const p of state.catalog) {
      const sel = p.id === selectedId ? "selected" : "";
      opts.push(
        `<option value="${escapeHTML(p.id)}" ${sel}>${escapeHTML(p.name)} (${formatINR(p.rate)})</option>`
      );
    }
    return opts.join("");
  }

  function renderItemsTable() {
    const container = $("items-tbody");
    container.innerHTML = state.quote.items
      .map((item, idx) => {
        const calc = computeLine(item);
        return `
          <div class="item-row-card" data-row-id="${escapeHTML(item.rowId)}">
            <div class="item-row-top">
              <span class="row-sr-badge">#${idx + 1}</span>
              <select class="item-catalog-select" aria-label="Select product from catalog">
                ${buildCatalogOptions(item.catalogId)}
              </select>
              <button type="button" class="btn-danger-ghost item-remove-btn" title="Remove row" aria-label="Remove item">&times;</button>
            </div>

            <div class="item-row-fields">
              <input type="text" class="item-name-input product-name-custom" placeholder="Product name" value="${escapeHTML(item.name)}" />
              <input type="text" class="item-desc-input" placeholder="Description / specs" value="${escapeHTML(item.description)}" />
            </div>

            <div class="item-row-metrics">
              <div class="item-metric-field">
                <label>HSN</label>
                <input type="text" class="item-hsn-input" value="${escapeHTML(item.hsn)}" placeholder="HSN" />
              </div>
              <div class="item-metric-field">
                <label>Qty</label>
                <input type="number" class="item-qty-input" min="1" step="1" value="${item.qty}" />
              </div>
              <div class="item-metric-field">
                <label>Rate (₹)</label>
                <input type="number" class="item-rate-input" min="0" step="1" value="${item.rate}" />
              </div>
              <div class="item-metric-field">
                <label>Disc %</label>
                <input type="number" class="item-disc-input" min="0" max="100" step="0.5" value="${item.discountPct}" />
              </div>
              <div class="item-metric-field">
                <label>GST %</label>
                <input type="number" class="item-gst-input" min="0" max="28" step="0.5" value="${item.gstPct}" />
              </div>
              <div class="row-amount">
                <span class="row-total-text">${formatINR(calc.total)}</span>
                <span class="row-amount-sub">Taxable: ${formatINR(calc.taxable)}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function syncFormFromState() {
    const q = state.quote;
    $("quote-number").value = q.quoteNumber;
    $("quote-date").value = q.date;
    $("quote-validity").value = q.validityDays;

    $("cust-name").value = q.customer.name;
    $("cust-company").value = q.customer.company;
    $("cust-phone").value = q.customer.phone;
    $("cust-gstin").value = q.customer.gstin;
    $("cust-state").value = STATE_BY_CODE[q.customer.stateCode] ? q.customer.stateCode : "27";
    $("cust-address").value = q.customer.address;

    $("charge-transport").value = q.charges.transport;
    $("charge-installation").value = q.charges.installation;
    $("charge-extra-gst").value = String(q.charges.extraGstPct);

    $("term-warranty").value = q.terms.warranty;
    $("term-delivery").value = q.terms.delivery;
    $("term-payment").value = q.terms.payment;
    $("term-installation").value = q.terms.installation;
    $("term-validity").value = q.terms.validity;

    renderItemsTable();
    updateEditingStatusPill();
    renderCalculationsAndPreview();
  }

  function renderEditorSummary(calc) {
    const el = $("editor-calc-summary");
    const taxRows = calc.isSameState
      ? `
        <div class="calc-row"><span>CGST</span><span>${formatINR(calc.cgst)}</span></div>
        <div class="calc-row"><span>SGST</span><span>${formatINR(calc.sgst)}</span></div>
      `
      : `<div class="calc-row"><span>IGST</span><span>${formatINR(calc.igst)}</span></div>`;

    el.innerHTML = `
      <div class="calc-row"><span>Gross Equipment Subtotal</span><span>${formatINR(calc.grossSubtotal)}</span></div>
      ${calc.totalDiscount > 0 ? `<div class="calc-row"><span>Item Discounts</span><span>- ${formatINR(calc.totalDiscount)}</span></div>` : ""}
      ${calc.transport > 0 ? `<div class="calc-row"><span>Transport Charges</span><span>${formatINR(calc.transport)}</span></div>` : ""}
      ${calc.installation > 0 ? `<div class="calc-row"><span>Installation Charges</span><span>${formatINR(calc.installation)}</span></div>` : ""}
      <div class="calc-row"><span>Total Taxable Value</span><span>${formatINR(calc.totalTaxable)}</span></div>
      ${taxRows}
      <div class="calc-row total"><span>Grand Total</span><span>${formatINR(calc.grandTotal)}</span></div>
      <div class="calc-words">${escapeHTML(calc.amountInWords)}</div>
    `;
  }

  function getInitials(name) {
    const words = (name || "FQ").trim().split(/\s+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function renderQuotationPreview(calc) {
    const c = state.company;
    const q = state.quote;
    const validUntil = addDaysISO(q.date, q.validityDays);

    const logoHtml = c.logoDataUrl
      ? `<img src="${c.logoDataUrl}" alt="Company Logo" class="qt-logo" />`
      : `<div class="qt-logo-fallback">${escapeHTML(getInitials(c.name))}</div>`;

    const companyStateName = STATE_BY_CODE[calc.companyState] || "";
    const customerStateName = STATE_BY_CODE[calc.customerState] || "";

    const rowsHtml = q.items
      .map((item, index) => {
        const line = calc.lineResults[index];
        return `
          <tr>
            <td class="center">${index + 1}</td>
            <td>
              <div class="qt-item-title">${escapeHTML(item.name || "Gym Equipment Item")}</div>
              ${item.description ? `<div class="qt-item-desc">${escapeHTML(item.description)}</div>` : ""}
            </td>
            <td class="center">${escapeHTML(item.hsn || "-")}</td>
            <td class="center">${line.qty}</td>
            <td class="num">${formatINR(line.rate)}</td>
            <td class="center">${line.discountPct > 0 ? `${line.discountPct}%` : "-"}</td>
            <td class="center">${line.gstPct}%</td>
            <td class="num"><strong>${formatINR(line.total)}</strong></td>
          </tr>
        `;
      })
      .join("");

    const taxRows = calc.isSameState
      ? `
        <tr><td>CGST</td><td class="num">${formatINR(calc.cgst)}</td></tr>
        <tr><td>SGST</td><td class="num">${formatINR(calc.sgst)}</td></tr>
      `
      : `<tr><td>IGST</td><td class="num">${formatINR(calc.igst)}</td></tr>`;

    const termsList = [
      { label: "Warranty", val: q.terms.warranty },
      { label: "Delivery Time", val: q.terms.delivery },
      { label: "Payment Terms", val: q.terms.payment },
      { label: "Installation", val: q.terms.installation },
      { label: "Validity", val: q.terms.validity }
    ]
      .filter((t) => t.val && t.val.trim())
      .map((t) => `<li><strong>${escapeHTML(t.label)}:</strong> ${escapeHTML(t.val)}</li>`)
      .join("");

    const hasBank = c.bankName || c.bankAccount || c.bankIfsc;

    $("quotation-paper").innerHTML = `
      <header class="qt-header">
        <div class="qt-company-block">
          ${logoHtml}
          <div>
            <h1 class="qt-company-name">${escapeHTML(c.name || "Your Gym Equipment Co.")}</h1>
            ${c.tagline ? `<p class="qt-company-tagline">${escapeHTML(c.tagline)}</p>` : ""}
            <div class="qt-company-meta">
              ${c.address ? `<div>${escapeHTML(c.address)}</div>` : ""}
              <div>
                ${c.phone ? `Ph: ${escapeHTML(c.phone)}` : ""}
                ${c.phone && c.email ? " &nbsp;|&nbsp; " : ""}
                ${c.email ? `Email: ${escapeHTML(c.email)}` : ""}
              </div>
              ${c.gstin ? `<div><strong>GSTIN:</strong> ${escapeHTML(c.gstin.toUpperCase())} ${companyStateName ? `(${escapeHTML(companyStateName)})` : ""}</div>` : ""}
            </div>
          </div>
        </div>

        <div class="qt-doc-meta">
          <div class="qt-doc-title">QUOTATION</div>
          <table class="qt-meta-table">
            <tr><td>Quote No:</td><td>${escapeHTML(q.quoteNumber || "-")}</td></tr>
            <tr><td>Date:</td><td>${escapeHTML(formatDateIN(q.date))}</td></tr>
            <tr><td>Valid Until:</td><td>${escapeHTML(formatDateIN(validUntil))}</td></tr>
          </table>
        </div>
      </header>

      <section class="qt-parties">
        <div class="qt-box">
          <div class="qt-box-title">Quotation For</div>
          <div class="qt-customer-name">
            ${escapeHTML(q.customer.company || q.customer.name || "Valued Customer")}
          </div>
          ${q.customer.company && q.customer.name ? `<div>Attn: ${escapeHTML(q.customer.name)}</div>` : ""}
          ${q.customer.address ? `<div>${escapeHTML(q.customer.address)}</div>` : ""}
          <div>
            ${q.customer.phone ? `Phone: ${escapeHTML(q.customer.phone)}` : ""}
          </div>
          ${q.customer.gstin ? `<div><strong>GSTIN:</strong> ${escapeHTML(q.customer.gstin.toUpperCase())}</div>` : ""}
        </div>

        <div class="qt-box">
          <div class="qt-box-title">Supply &amp; Tax Details</div>
          <div><strong>Place of Supply:</strong> ${escapeHTML(customerStateName)} (${escapeHTML(calc.customerState)})</div>
          <div><strong>Tax Regime:</strong> ${calc.isSameState ? "Intra-State (CGST + SGST)" : "Inter-State (IGST)"}</div>
          <div><strong>Validity Period:</strong> ${Number(q.validityDays) || 15} Days</div>
        </div>
      </section>

      <table class="qt-items-table">
        <thead>
          <tr>
            <th class="center" style="width: 34px;">Sr</th>
            <th>Product &amp; Description</th>
            <th class="center" style="width: 72px;">HSN</th>
            <th class="center" style="width: 40px;">Qty</th>
            <th class="num" style="width: 86px;">Rate</th>
            <th class="center" style="width: 46px;">Disc</th>
            <th class="center" style="width: 46px;">GST</th>
            <th class="num" style="width: 98px;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <section class="qt-summary-grid">
        <div>
          <div class="qt-words-box">
            <div class="qt-words-label">Amount Chargeable (In Words)</div>
            <div class="qt-words-val">${escapeHTML(calc.amountInWords)}</div>
          </div>

          ${
            hasBank
              ? `
            <div class="qt-bank-box">
              <div class="qt-box-title" style="margin-bottom: 4px;">Company Bank Details</div>
              ${c.bankName ? `<div><strong>Bank:</strong> ${escapeHTML(c.bankName)}</div>` : ""}
              ${c.bankAccount ? `<div><strong>A/C No:</strong> ${escapeHTML(c.bankAccount)}</div>` : ""}
              ${c.bankIfsc ? `<div><strong>IFSC:</strong> ${escapeHTML(c.bankIfsc.toUpperCase())}</div>` : ""}
              ${c.bankBranch ? `<div><strong>Branch:</strong> ${escapeHTML(c.bankBranch)}</div>` : ""}
            </div>
          `
              : ""
          }
        </div>

        <div>
          <table class="qt-totals-table">
            <tr><td>Gross Subtotal</td><td class="num">${formatINR(calc.grossSubtotal)}</td></tr>
            ${calc.totalDiscount > 0 ? `<tr><td>Discount</td><td class="num">- ${formatINR(calc.totalDiscount)}</td></tr>` : ""}
            ${calc.transport > 0 ? `<tr><td>Transport Charges</td><td class="num">${formatINR(calc.transport)}</td></tr>` : ""}
            ${calc.installation > 0 ? `<tr><td>Installation Charges</td><td class="num">${formatINR(calc.installation)}</td></tr>` : ""}
            <tr><td>Taxable Value</td><td class="num">${formatINR(calc.totalTaxable)}</td></tr>
            ${taxRows}
            <tr class="qt-grand-row">
              <td>Grand Total</td>
              <td class="num">${formatINR(calc.grandTotal)}</td>
            </tr>
          </table>
        </div>
      </section>

      ${
        termsList
          ? `
        <section class="qt-terms-box">
          <div class="qt-box-title">Terms &amp; Conditions</div>
          <ul class="qt-terms-list">${termsList}</ul>
        </section>
      `
          : ""
      }

      <footer class="qt-footer">
        <div class="qt-declaration">
          <strong>Declaration:</strong> Prices quoted are based on current specifications and taxes.
          Goods once sold will be covered as per standard manufacturer warranty terms stated above.
        </div>
        <div class="qt-signature">
          <div class="qt-sig-for">For ${escapeHTML(c.name || "Company")}</div>
          <div class="qt-sig-line">${escapeHTML(c.signatory || "Authorized Signatory")}</div>
        </div>
      </footer>
    `;

    scalePreview();
  }

  function renderCalculationsAndPreview() {
    const calc = calculateTotals(state.quote, state.company);
    updateTaxModePill(calc);
    renderEditorSummary(calc);
    renderQuotationPreview(calc);
  }

  function scalePreview() {
    const container = $("preview-scroll-area");
    const wrapper = $("preview-scale-wrapper");
    const paper = $("quotation-paper");
    if (!container || !wrapper || !paper) return;

    const avail = container.clientWidth - 36;
    if (avail <= 0) return;

    const scale = Math.min(1, avail / 794);
    wrapper.style.transform = `scale(${scale})`;

    const paperHeight = paper.offsetHeight || 1122;
    const scaledHeight = paperHeight * scale;
    wrapper.style.marginBottom = `${scaledHeight - paperHeight}px`;
  }

  // Row updates without losing input focus
  function updateSingleRowCalculation(rowEl, item) {
    const calc = computeLine(item);
    rowEl.querySelector(".row-total-text").textContent = formatINR(calc.total);
    rowEl.querySelector(".row-amount-sub").textContent = `Taxable: ${formatINR(calc.taxable)}`;
    renderCalculationsAndPreview();
  }

  // Event Binding: Editor
  function bindEditorEvents() {
    $("quote-number").addEventListener("input", (e) => {
      state.quote.quoteNumber = e.target.value;
      renderCalculationsAndPreview();
    });

    $("quote-date").addEventListener("input", (e) => {
      state.quote.date = e.target.value;
      renderCalculationsAndPreview();
    });

    $("quote-validity").addEventListener("input", (e) => {
      const days = Math.max(1, Number(e.target.value) || 15);
      state.quote.validityDays = days;
      const valTermInput = $("term-validity");
      if (/^This quotation is valid for \d+ days from the date of issue\.$/i.test(valTermInput.value.trim())) {
        const nextText = `This quotation is valid for ${days} days from the date of issue.`;
        valTermInput.value = nextText;
        state.quote.terms.validity = nextText;
      }
      renderCalculationsAndPreview();
    });

    $("cust-name").addEventListener("input", (e) => {
      state.quote.customer.name = e.target.value;
      renderCalculationsAndPreview();
    });
    $("cust-company").addEventListener("input", (e) => {
      state.quote.customer.company = e.target.value;
      renderCalculationsAndPreview();
    });
    $("cust-phone").addEventListener("input", (e) => {
      state.quote.customer.phone = e.target.value;
      renderCalculationsAndPreview();
    });
    $("cust-address").addEventListener("input", (e) => {
      state.quote.customer.address = e.target.value;
      renderCalculationsAndPreview();
    });
    $("cust-state").addEventListener("change", (e) => {
      state.quote.customer.stateCode = e.target.value;
      renderCalculationsAndPreview();
    });
    $("cust-gstin").addEventListener("input", (e) => {
      const val = e.target.value.toUpperCase();
      state.quote.customer.gstin = val;
      const detected = extractStateCodeFromGSTIN(val);
      if (detected) {
        state.quote.customer.stateCode = detected;
        $("cust-state").value = detected;
      }
      renderCalculationsAndPreview();
    });

    // Items card list delegation
    const itemsContainer = $("items-tbody");
    itemsContainer.addEventListener("change", (e) => {
      if (!e.target.classList.contains("item-catalog-select")) return;
      const card = e.target.closest(".item-row-card");
      if (!card) return;
      const rowId = card.dataset.rowId;
      const item = state.quote.items.find((x) => x.rowId === rowId);
      if (!item) return;

      const product = state.catalog.find((p) => p.id === e.target.value);
      if (product) {
        item.catalogId = product.id;
        item.name = product.name;
        item.description = product.description || "";
        item.hsn = product.hsn || "95069190";
        item.rate = Number(product.rate) || 0;
        item.gstPct = Number(product.gst) || 18;

        card.querySelector(".item-name-input").value = item.name;
        card.querySelector(".item-desc-input").value = item.description;
        card.querySelector(".item-hsn-input").value = item.hsn;
        card.querySelector(".item-rate-input").value = item.rate;
        card.querySelector(".item-gst-input").value = item.gstPct;
        updateSingleRowCalculation(card, item);
      } else {
        item.catalogId = "";
      }
    });

    itemsContainer.addEventListener("input", (e) => {
      const card = e.target.closest(".item-row-card");
      if (!card) return;
      const rowId = card.dataset.rowId;
      const item = state.quote.items.find((x) => x.rowId === rowId);
      if (!item) return;

      if (e.target.classList.contains("item-name-input")) item.name = e.target.value;
      else if (e.target.classList.contains("item-desc-input")) item.description = e.target.value;
      else if (e.target.classList.contains("item-hsn-input")) item.hsn = e.target.value;
      else if (e.target.classList.contains("item-qty-input")) item.qty = e.target.value;
      else if (e.target.classList.contains("item-rate-input")) item.rate = e.target.value;
      else if (e.target.classList.contains("item-disc-input")) item.discountPct = e.target.value;
      else if (e.target.classList.contains("item-gst-input")) item.gstPct = e.target.value;

      updateSingleRowCalculation(card, item);
    });

    itemsContainer.addEventListener("click", (e) => {
      const btn = e.target.closest(".item-remove-btn");
      if (!btn) return;
      if (state.quote.items.length <= 1) {
        showToast("Quotation must have at least one item row.", "error");
        return;
      }
      const card = btn.closest(".item-row-card");
      const rowId = card.dataset.rowId;
      state.quote.items = state.quote.items.filter((x) => x.rowId !== rowId);
      renderItemsTable();
      renderCalculationsAndPreview();
    });

    const addItemHandler = () => {
      state.quote.items.push(createEmptyItem());
      renderItemsTable();
      renderCalculationsAndPreview();
    };
    $("btn-add-item").addEventListener("click", addItemHandler);
    $("btn-add-item-bottom").addEventListener("click", addItemHandler);

    // Extra charges
    $("charge-transport").addEventListener("input", (e) => {
      state.quote.charges.transport = e.target.value;
      renderCalculationsAndPreview();
    });
    $("charge-installation").addEventListener("input", (e) => {
      state.quote.charges.installation = e.target.value;
      renderCalculationsAndPreview();
    });
    $("charge-extra-gst").addEventListener("change", (e) => {
      state.quote.charges.extraGstPct = Number(e.target.value) || 0;
      renderCalculationsAndPreview();
    });

    // Terms
    $("term-warranty").addEventListener("input", (e) => {
      state.quote.terms.warranty = e.target.value;
      renderCalculationsAndPreview();
    });
    $("term-delivery").addEventListener("input", (e) => {
      state.quote.terms.delivery = e.target.value;
      renderCalculationsAndPreview();
    });
    $("term-payment").addEventListener("input", (e) => {
      state.quote.terms.payment = e.target.value;
      renderCalculationsAndPreview();
    });
    $("term-installation").addEventListener("input", (e) => {
      state.quote.terms.installation = e.target.value;
      renderCalculationsAndPreview();
    });
    $("term-validity").addEventListener("input", (e) => {
      state.quote.terms.validity = e.target.value;
      renderCalculationsAndPreview();
    });

    $("btn-reset-terms").addEventListener("click", () => {
      state.quote.terms = {
        ...DEFAULT_TERMS,
        validity: `This quotation is valid for ${state.quote.validityDays || 15} days from the date of issue.`
      };
      $("term-warranty").value = state.quote.terms.warranty;
      $("term-delivery").value = state.quote.terms.delivery;
      $("term-payment").value = state.quote.terms.payment;
      $("term-installation").value = state.quote.terms.installation;
      $("term-validity").value = state.quote.terms.validity;
      renderCalculationsAndPreview();
      showToast("Terms reset to defaults.");
    });

    // Save / PDF / WhatsApp / New Quote
    $("btn-save-quote").addEventListener("click", saveCurrentQuotation);
    $("btn-save-quote-top").addEventListener("click", saveCurrentQuotation);
    $("btn-pdf-editor").addEventListener("click", downloadPDF);
    $("btn-pdf-top").addEventListener("click", downloadPDF);
    $("btn-whatsapp-editor").addEventListener("click", shareOnWhatsApp);
    $("btn-whatsapp-top").addEventListener("click", shareOnWhatsApp);

    $("btn-new-quote").addEventListener("click", () => {
      state.quote = createFreshQuote();
      syncFormFromState();
      showToast(`Started new quotation ${state.quote.quoteNumber}`);
    });
  }

  // Save Quotation to History
  function saveCurrentQuotation() {
    const q = structuredClone(state.quote);
    const calc = calculateTotals(q, state.company);
    q.grandTotal = calc.grandTotal;
    q.updatedAt = new Date().toISOString();

    if (!q.quoteNumber || !q.quoteNumber.trim()) {
      q.quoteNumber = getNextQuoteNumber(state.history);
      state.quote.quoteNumber = q.quoteNumber;
      $("quote-number").value = q.quoteNumber;
    }

    if (q.id) {
      const idx = state.history.findIndex((h) => h.id === q.id);
      if (idx >= 0) {
        state.history[idx] = q;
      } else {
        state.history.unshift(q);
      }
    } else {
      q.id = uid("qt");
      q.createdAt = q.updatedAt;
      state.quote.id = q.id;
      state.history.unshift(q);
    }

    bumpQuoteCounterFromNumber(q.quoteNumber);
    saveHistory(state.history);
    updateBadges();
    updateEditingStatusPill();
    showToast(`Saved quotation ${q.quoteNumber}`);
  }

  // PDF Export (A4)
  async function downloadPDF() {
    if (!window.html2canvas || !window.jspdf) {
      showToast("PDF library not loaded yet. Please try again.", "error");
      return;
    }

    const buttons = [$("btn-pdf-editor"), $("btn-pdf-top")];
    const origLabels = buttons.map((b) => b.textContent);
    buttons.forEach((b) => {
      b.disabled = true;
      b.textContent = "Generating PDF...";
    });

    let offscreenHost = null;
    try {
      const sourcePaper = $("quotation-paper");
      offscreenHost = document.createElement("div");
      offscreenHost.style.position = "fixed";
      offscreenHost.style.left = "-10000px";
      offscreenHost.style.top = "0";
      offscreenHost.style.width = "794px";
      offscreenHost.style.background = "#ffffff";
      offscreenHost.style.zIndex = "-1";

      const clone = sourcePaper.cloneNode(true);
      clone.style.boxShadow = "none";
      clone.style.margin = "0";
      clone.style.width = "794px";
      offscreenHost.appendChild(clone);
      document.body.appendChild(offscreenHost);

      const canvas = await window.html2canvas(clone, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        windowWidth: 794
      });

      const imgData = canvas.toDataURL("image/jpeg", 0.94);
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
      });

      const pageWidth = 210;
      const pageHeight = 297;
      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 2) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const rawName = (state.quote.quoteNumber || "quotation").trim();
      const safeName = rawName.replace(/[^a-zA-Z0-9_-]+/g, "_");
      pdf.save(`${safeName}.pdf`);
      showToast(`Downloaded ${safeName}.pdf`);
    } catch (err) {
      console.error("PDF generation failed:", err);
      showToast("Could not generate PDF. Please check console.", "error");
    } finally {
      if (offscreenHost) offscreenHost.remove();
      buttons.forEach((b, i) => {
        b.disabled = false;
        b.textContent = origLabels[i];
      });
    }
  }

  // Share on WhatsApp
  function shareOnWhatsApp() {
    const q = state.quote;
    const c = state.company;
    const calc = calculateTotals(q, c);
    const validUntil = formatDateIN(addDaysISO(q.date, q.validityDays));

    const itemLines = q.items
      .map((item, idx) => {
        const line = calc.lineResults[idx];
        return `${idx + 1}. ${item.name || "Gym Equipment"} x ${line.qty} = ${formatINR(line.total)}`;
      })
      .join("\n");

    const customerTitle = [q.customer.name, q.customer.company].filter(Boolean).join(" — ") || "Valued Customer";
    const lines = [
      `*QUOTATION: ${q.quoteNumber}*`,
      `From: *${c.name}*`,
      `Date: ${formatDateIN(q.date)} | Valid Until: ${validUntil}`,
      `To: ${customerTitle}`,
      "",
      "*Items:*",
      itemLines
    ];

    if (calc.transport > 0) lines.push(`Transport: ${formatINR(calc.transport)}`);
    if (calc.installation > 0) lines.push(`Installation: ${formatINR(calc.installation)}`);

    lines.push(
      "",
      `*Grand Total: ${formatINR(calc.grandTotal)}* (Incl. GST)`,
      `(${calc.amountInWords})`,
      "",
      `Payment: ${q.terms.payment}`,
      `Contact: ${c.phone}`
    );

    const text = lines.join("\n");
    const digits = (q.customer.phone || "").replace(/\D/g, "");
    let waTarget = "";
    if (digits.length === 10) waTarget = `91${digits}`;
    else if (digits.length >= 11) waTarget = digits;

    const url = waTarget
      ? `https://wa.me/${waTarget}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }

    window.open(url, "_blank", "noopener");
    showToast("Opened WhatsApp share (summary copied).");
  }

  // Modals: Open / Close
  function openModal(id) {
    $(id).hidden = false;
  }

  function closeModal(id) {
    $(id).hidden = true;
  }

  function bindModalCloseHandlers() {
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.close));
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop").forEach((m) => {
          m.hidden = true;
        });
      }
    });
  }

  // Company Settings Modal
  let pendingLogoDataUrl = "";

  function renderSettingsLogoPreview(dataUrl) {
    const box = $("settings-logo-preview");
    if (dataUrl) {
      box.innerHTML = `<img src="${dataUrl}" alt="Logo preview" />`;
    } else {
      box.innerHTML = "<span>No Logo</span>";
    }
  }

  function openSettingsModal() {
    const c = state.company;
    pendingLogoDataUrl = c.logoDataUrl || "";
    renderSettingsLogoPreview(pendingLogoDataUrl);

    $("comp-name").value = c.name || "";
    $("comp-tagline").value = c.tagline || "";
    $("comp-phone").value = c.phone || "";
    $("comp-email").value = c.email || "";
    $("comp-gstin").value = c.gstin || "";
    $("comp-state").value = c.stateCode || "27";
    $("comp-address").value = c.address || "";
    $("comp-bank-name").value = c.bankName || "";
    $("comp-bank-ac").value = c.bankAccount || "";
    $("comp-bank-ifsc").value = c.bankIfsc || "";
    $("comp-bank-branch").value = c.bankBranch || "";
    $("comp-signatory").value = c.signatory || "Authorized Signatory";
    openModal("modal-settings");
  }

  function bindSettingsEvents() {
    $("btn-open-settings").addEventListener("click", openSettingsModal);

    $("comp-gstin").addEventListener("input", (e) => {
      const code = extractStateCodeFromGSTIN(e.target.value);
      if (code) $("comp-state").value = code;
    });

    $("comp-logo-input").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 1.5 * 1024 * 1024) {
        showToast("Please choose an image smaller than 1.5 MB.", "error");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        pendingLogoDataUrl = String(reader.result || "");
        renderSettingsLogoPreview(pendingLogoDataUrl);
      };
      reader.readAsDataURL(file);
    });

    $("btn-remove-logo").addEventListener("click", () => {
      pendingLogoDataUrl = "";
      $("comp-logo-input").value = "";
      renderSettingsLogoPreview("");
    });

    $("form-company-settings").addEventListener("submit", (e) => {
      e.preventDefault();
      const gstin = $("comp-gstin").value.trim().toUpperCase();
      const detectedState = extractStateCodeFromGSTIN(gstin);

      state.company = {
        name: $("comp-name").value.trim(),
        tagline: $("comp-tagline").value.trim(),
        logoDataUrl: pendingLogoDataUrl,
        phone: $("comp-phone").value.trim(),
        email: $("comp-email").value.trim(),
        gstin,
        stateCode: detectedState || $("comp-state").value,
        address: $("comp-address").value.trim(),
        bankName: $("comp-bank-name").value.trim(),
        bankAccount: $("comp-bank-ac").value.trim(),
        bankIfsc: $("comp-bank-ifsc").value.trim().toUpperCase(),
        bankBranch: $("comp-bank-branch").value.trim(),
        signatory: $("comp-signatory").value.trim() || "Authorized Signatory"
      };

      saveCompany(state.company);
      renderCalculationsAndPreview();
      closeModal("modal-settings");
      showToast("Company settings saved.");
    });
  }

  // Product Catalog Modal
  function renderCatalogTable(filterText = "") {
    const query = filterText.trim().toLowerCase();
    const list = state.catalog.filter(
      (p) =>
        !query ||
        p.name.toLowerCase().includes(query) ||
        (p.description || "").toLowerCase().includes(query) ||
        (p.hsn || "").toLowerCase().includes(query)
    );

    const tbody = $("catalog-tbody");
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 24px; color: #64748b;">No matching products found.</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map(
        (p) => `
        <tr data-cat-id="${escapeHTML(p.id)}">
          <td><strong>${escapeHTML(p.name)}</strong></td>
          <td style="color:#475569; font-size:12px;">${escapeHTML(p.description || "-")}</td>
          <td>${escapeHTML(p.hsn || "-")}</td>
          <td style="text-align:right; font-weight:700; font-variant-numeric:tabular-nums;">${formatINR(p.rate)}</td>
          <td style="text-align:center;">${p.gst}%</td>
          <td style="text-align:right; white-space:nowrap;">
            <button type="button" class="btn btn-ghost btn-sm cat-edit-btn">Edit</button>
            <button type="button" class="btn-danger-ghost cat-del-btn" title="Delete">Delete</button>
          </td>
        </tr>
      `
      )
      .join("");
  }

  function resetCatalogForm() {
    $("cat-edit-id").value = "";
    $("cat-name").value = "";
    $("cat-hsn").value = "95069190";
    $("cat-rate").value = "";
    $("cat-gst").value = "18";
    $("cat-desc").value = "";
    $("btn-cat-submit").textContent = "Add Product";
    $("btn-cat-cancel-edit").hidden = true;
  }

  function openCatalogModal() {
    resetCatalogForm();
    $("catalog-search").value = "";
    renderCatalogTable();
    openModal("modal-catalog");
  }

  function bindCatalogEvents() {
    $("btn-open-catalog").addEventListener("click", openCatalogModal);
    $("btn-manage-catalog-inline").addEventListener("click", openCatalogModal);

    $("catalog-search").addEventListener("input", (e) => {
      renderCatalogTable(e.target.value);
    });

    $("btn-cat-cancel-edit").addEventListener("click", resetCatalogForm);

    $("form-catalog-item").addEventListener("submit", (e) => {
      e.preventDefault();
      const editId = $("cat-edit-id").value;
      const entry = {
        id: editId || uid("cat"),
        name: $("cat-name").value.trim(),
        hsn: $("cat-hsn").value.trim() || "95069190",
        rate: Math.max(0, Number($("cat-rate").value) || 0),
        gst: Math.max(0, Number($("cat-gst").value) || 0),
        description: $("cat-desc").value.trim()
      };

      if (!entry.name) return;

      if (editId) {
        const idx = state.catalog.findIndex((p) => p.id === editId);
        if (idx >= 0) state.catalog[idx] = entry;
        showToast(`Updated "${entry.name}" in catalog.`);
      } else {
        state.catalog.unshift(entry);
        showToast(`Added "${entry.name}" to catalog.`);
      }

      saveCatalog(state.catalog);
      updateBadges();
      renderCatalogTable($("catalog-search").value);
      renderItemsTable();
      resetCatalogForm();
    });

    $("catalog-tbody").addEventListener("click", (e) => {
      const tr = e.target.closest("tr");
      if (!tr) return;
      const id = tr.dataset.catId;
      const product = state.catalog.find((p) => p.id === id);
      if (!product) return;

      if (e.target.classList.contains("cat-edit-btn")) {
        $("cat-edit-id").value = product.id;
        $("cat-name").value = product.name;
        $("cat-hsn").value = product.hsn;
        $("cat-rate").value = product.rate;
        $("cat-gst").value = product.gst;
        $("cat-desc").value = product.description || "";
        $("btn-cat-submit").textContent = "Update Product";
        $("btn-cat-cancel-edit").hidden = false;
      } else if (e.target.classList.contains("cat-del-btn")) {
        state.catalog = state.catalog.filter((p) => p.id !== id);
        saveCatalog(state.catalog);
        updateBadges();
        renderCatalogTable($("catalog-search").value);
        renderItemsTable();
        showToast(`Deleted "${product.name}".`);
      }
    });

    $("btn-reset-catalog").addEventListener("click", () => {
      state.catalog = structuredClone(DEFAULT_CATALOG);
      saveCatalog(state.catalog);
      updateBadges();
      renderCatalogTable($("catalog-search").value);
      renderItemsTable();
      resetCatalogForm();
      showToast("Catalog restored to default 9 gym products.");
    });
  }

  // History Modal
  function renderHistoryList(filterText = "") {
    const query = filterText.trim().toLowerCase();
    const list = state.history.filter((q) => {
      if (!query) return true;
      const hay = [
        q.quoteNumber,
        q.customer?.name,
        q.customer?.company,
        q.customer?.phone
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(query);
    });

    const container = $("history-list");
    if (list.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          ${state.history.length === 0 ? "No saved quotations yet. Click <strong>Save Quotation</strong> to save one here." : "No quotations match your search."}
        </div>
      `;
      return;
    }

    container.innerHTML = list
      .map((q) => {
        const customerLabel = [q.customer?.company, q.customer?.name].filter(Boolean).join(" • ") || "Walk-in / Unspecified";
        const itemCount = Array.isArray(q.items) ? q.items.length : 0;
        const total = q.grandTotal !== undefined ? q.grandTotal : calculateTotals(q, state.company).grandTotal;

        return `
          <div class="history-card" data-quote-id="${escapeHTML(q.id)}">
            <div class="history-main">
              <div class="history-title-row">
                <span class="history-qnum">${escapeHTML(q.quoteNumber)}</span>
                <strong>${escapeHTML(customerLabel)}</strong>
              </div>
              <div class="history-meta">
                Date: ${escapeHTML(formatDateIN(q.date))} &nbsp;|&nbsp; ${itemCount} item${itemCount === 1 ? "" : "s"}
                ${q.customer?.phone ? ` &nbsp;|&nbsp; ${escapeHTML(q.customer.phone)}` : ""}
              </div>
            </div>
            <div class="history-right">
              <div class="history-total">${formatINR(total)}</div>
              <div class="history-actions">
                <button type="button" class="btn btn-secondary btn-sm hist-edit-btn">Edit</button>
                <button type="button" class="btn btn-ghost btn-sm hist-dup-btn">Duplicate</button>
                <button type="button" class="btn-danger-ghost hist-del-btn">Delete</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function bindHistoryEvents() {
    $("btn-open-history").addEventListener("click", () => {
      $("history-search").value = "";
      renderHistoryList();
      openModal("modal-history");
    });

    $("history-search").addEventListener("input", (e) => {
      renderHistoryList(e.target.value);
    });

    $("history-list").addEventListener("click", (e) => {
      const card = e.target.closest(".history-card");
      if (!card) return;
      const id = card.dataset.quoteId;
      const found = state.history.find((q) => q.id === id);
      if (!found) return;

      if (e.target.classList.contains("hist-edit-btn")) {
        state.quote = structuredClone(found);
        syncFormFromState();
        closeModal("modal-history");
        showToast(`Loaded ${found.quoteNumber} for editing.`);
      } else if (e.target.classList.contains("hist-dup-btn")) {
        const copy = structuredClone(found);
        copy.id = null;
        copy.quoteNumber = getNextQuoteNumber(state.history);
        copy.date = todayISO();
        copy.items = copy.items.map((it) => ({ ...it, rowId: uid("row") }));
        state.quote = copy;
        syncFormFromState();
        closeModal("modal-history");
        showToast(`Duplicated as ${copy.quoteNumber}.`);
      } else if (e.target.classList.contains("hist-del-btn")) {
        state.history = state.history.filter((q) => q.id !== id);
        saveHistory(state.history);
        if (state.quote.id === id) {
          state.quote.id = null;
          updateEditingStatusPill();
        }
        updateBadges();
        renderHistoryList($("history-search").value);
        showToast(`Deleted quotation ${found.quoteNumber}.`);
      }
    });
  }

  // Mobile View Tabs
  function bindMobileTabs() {
    const workspace = document.querySelector(".workspace");
    const tabs = document.querySelectorAll(".mobile-tab");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const view = tab.dataset.view;
        workspace.dataset.activeView = view;
        tabs.forEach((t) => {
          const isActive = t.dataset.view === view;
          t.classList.toggle("active", isActive);
          t.setAttribute("aria-selected", String(isActive));
        });
        if (view === "preview") {
          setTimeout(scalePreview, 20);
        }
      });
    });
  }

  // Initialize
  function init() {
    populateStateSelect($("cust-state"), "27");
    populateStateSelect($("comp-state"), state.company.stateCode || "27");

    state.quote = createFreshQuote();
    updateBadges();
    bindEditorEvents();
    bindModalCloseHandlers();
    bindSettingsEvents();
    bindCatalogEvents();
    bindHistoryEvents();
    bindMobileTabs();

    syncFormFromState();
    window.addEventListener("resize", scalePreview);
  }

  document.addEventListener("DOMContentLoaded", init);
})();

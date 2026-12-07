(function (global) {
  "use strict";

  const INDIAN_STATES = [
    { code: "01", name: "Jammu & Kashmir" },
    { code: "02", name: "Himachal Pradesh" },
    { code: "03", name: "Punjab" },
    { code: "04", name: "Chandigarh" },
    { code: "05", name: "Uttarakhand" },
    { code: "06", name: "Haryana" },
    { code: "07", name: "Delhi" },
    { code: "08", name: "Rajasthan" },
    { code: "09", name: "Uttar Pradesh" },
    { code: "10", name: "Bihar" },
    { code: "11", name: "Sikkim" },
    { code: "12", name: "Arunachal Pradesh" },
    { code: "13", name: "Nagaland" },
    { code: "14", name: "Manipur" },
    { code: "15", name: "Mizoram" },
    { code: "16", name: "Tripura" },
    { code: "17", name: "Meghalaya" },
    { code: "18", name: "Assam" },
    { code: "19", name: "West Bengal" },
    { code: "20", name: "Jharkhand" },
    { code: "21", name: "Odisha" },
    { code: "22", name: "Chhattisgarh" },
    { code: "23", name: "Madhya Pradesh" },
    { code: "24", name: "Gujarat" },
    { code: "26", name: "Dadra & Nagar Haveli and Daman & Diu" },
    { code: "27", name: "Maharashtra" },
    { code: "29", name: "Karnataka" },
    { code: "30", name: "Goa" },
    { code: "31", name: "Lakshadweep" },
    { code: "32", name: "Kerala" },
    { code: "33", name: "Tamil Nadu" },
    { code: "34", name: "Puducherry" },
    { code: "35", name: "Andaman & Nicobar Islands" },
    { code: "36", name: "Telangana" },
    { code: "37", name: "Andhra Pradesh" },
    { code: "38", name: "Ladakh" }
  ];

  const STATE_BY_CODE = Object.fromEntries(INDIAN_STATES.map((s) => [s.code, s.name]));

  function extractStateCodeFromGSTIN(gstin) {
    if (!gstin || typeof gstin !== "string") return null;
    const clean = gstin.trim().toUpperCase();
    if (clean.length < 2) return null;
    const code = clean.slice(0, 2);
    return STATE_BY_CODE[code] ? code : null;
  }

  function formatINR(value, alwaysDecimals = false) {
    const num = Number(value) || 0;
    const rounded = Math.round(num * 100) / 100;
    const hasFraction = Math.abs(rounded % 1) > 0.001;
    const formatted = new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: alwaysDecimals || hasFraction ? 2 : 0,
      maximumFractionDigits: 2
    }).format(rounded);
    return `₹ ${formatted}`;
  }

  function twoDigitWords(n) {
    const ones = [
      "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
      "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
      "Seventeen", "Eighteen", "Nineteen"
    ];
    const tens = [
      "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"
    ];
    if (n === 0) return "";
    if (n < 20) return ones[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o ? `${tens[t]} ${ones[o]}` : tens[t];
  }

  function intToIndianWords(num) {
    if (num === 0) return "Zero";
    const parts = [];

    const crores = Math.floor(num / 10000000);
    num %= 10000000;
    if (crores > 0) {
      parts.push(`${intToIndianWords(crores)} Crore`);
    }

    const lakhs = Math.floor(num / 100000);
    num %= 100000;
    if (lakhs > 0) {
      parts.push(`${twoDigitWords(lakhs)} Lakh`);
    }

    const thousands = Math.floor(num / 1000);
    num %= 1000;
    if (thousands > 0) {
      parts.push(`${twoDigitWords(thousands)} Thousand`);
    }

    const hundreds = Math.floor(num / 100);
    num %= 100;
    if (hundreds > 0) {
      parts.push(`${twoDigitWords(hundreds)} Hundred`);
    }

    if (num > 0) {
      parts.push(twoDigitWords(num));
    }

    return parts.join(" ").trim();
  }

  function numberToIndianWords(amount) {
    const num = Math.max(0, Number(amount) || 0);
    const rounded = Math.round(num * 100) / 100;
    const rupees = Math.floor(rounded);
    const paise = Math.round((rounded - rupees) * 100);

    if (rupees === 0 && paise === 0) {
      return "Rupees Zero Only";
    }

    let result = `Rupees ${intToIndianWords(rupees)}`;
    if (paise > 0) {
      result += ` and ${twoDigitWords(paise)} Paise`;
    }
    return `${result} Only`;
  }

  function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function addDaysISO(isoDate, days) {
    if (!isoDate) return "";
    const parts = isoDate.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return "";
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + (Number(days) || 0));
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatDateIN(isoDate) {
    if (!isoDate) return "-";
    const parts = isoDate.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  }

  function uid(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  global.AppUtils = {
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
  };
})(window);

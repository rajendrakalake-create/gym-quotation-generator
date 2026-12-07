(function (global) {
  "use strict";

  const STORAGE_KEYS = {
    COMPANY: "fitquote_company_v1",
    CATALOG: "fitquote_catalog_v1",
    HISTORY: "fitquote_history_v1",
    COUNTER: "fitquote_counter_v1"
  };

  const DEFAULT_COMPANY = {
    name: "IronCore Fitness Equipment Pvt. Ltd.",
    tagline: "Commercial & Home Gym Setup Specialists",
    logoDataUrl: "",
    address: "Plot 42, MIDC Industrial Area, Andheri East, Mumbai - 400093, Maharashtra",
    phone: "+91 98204 55120",
    email: "sales@ironcorefitness.in",
    gstin: "27AABCI4829F1Z5",
    stateCode: "27",
    bankName: "HDFC Bank",
    bankAccount: "50200048192034",
    bankIfsc: "HDFC0000412",
    bankBranch: "Andheri East, Mumbai (Current A/C)",
    signatory: "Authorized Signatory"
  };

  const DEFAULT_CATALOG = [
    {
      id: "cat_treadmill",
      name: "Commercial Treadmill",
      description: "5 HP AC motor, 22x60 inch running deck, LED console, 15% auto incline",
      hsn: "95069190",
      rate: 125000,
      gst: 18
    },
    {
      id: "cat_elliptical",
      name: "Elliptical Cross Trainer",
      description: "Self-generating commercial grade, 20 inch stride, 16 resistance levels",
      hsn: "95069190",
      rate: 78000,
      gst: 18
    },
    {
      id: "cat_spinbike",
      name: "Spin Bike",
      description: "Heavy-duty 22 kg flywheel, silent belt drive, micro-adjustable seat & handlebar",
      hsn: "95069190",
      rate: 32000,
      gst: 18
    },
    {
      id: "cat_dumbbell",
      name: "Rubber Dumbbell Set",
      description: "Hex/round rubber coated set (2.5 kg to 30 kg pairs, 12 pairs + 2-tier rack)",
      hsn: "95069190",
      rate: 68000,
      gst: 18
    },
    {
      id: "cat_bench",
      name: "Adjustable Weight Bench",
      description: "Heavy-gauge steel frame, flat/incline/decline positions, 400 kg load rating",
      hsn: "95069190",
      rate: 18500,
      gst: 18
    },
    {
      id: "cat_powerrack",
      name: "Power Rack",
      description: "3mm commercial steel squat cage with multi-grip pull-up bar, J-cups & safety spotters",
      hsn: "95069190",
      rate: 54000,
      gst: 18
    },
    {
      id: "cat_cable",
      name: "Cable Crossover",
      description: "Dual adjustable functional trainer with 2 x 100 kg weight stacks & attachments",
      hsn: "95069190",
      rate: 115000,
      gst: 18
    },
    {
      id: "cat_legpress",
      name: "45° Leg Press Machine",
      description: "Plate-loaded linear bearing carriage, diamond footplate, 450 kg capacity",
      hsn: "95069190",
      rate: 88000,
      gst: 18
    },
    {
      id: "cat_multigym",
      name: "4-Station Multi-Gym",
      description: "4 x 90 kg weight stacks: lat pulldown, chest press, pec deck, seated row & leg ext.",
      hsn: "95069190",
      rate: 165000,
      gst: 18
    }
  ];

  const DEFAULT_TERMS = {
    warranty: "12 Months comprehensive warranty on manufacturing defects; 24 Months on structural frame.",
    delivery: "Within 7–10 working days from order confirmation and advance payment receipt.",
    payment: "50% advance along with Purchase Order, balance 50% before dispatch.",
    installation: "On-site installation and demo provided by our certified technicians.",
    validity: "This quotation is valid for 15 days from the date of issue."
  };

  function safeParse(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return structuredClone(fallback);
      return JSON.parse(raw);
    } catch (_) {
      return structuredClone(fallback);
    }
  }

  function safeSave(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function loadCompany() {
    return { ...DEFAULT_COMPANY, ...safeParse(STORAGE_KEYS.COMPANY, DEFAULT_COMPANY) };
  }

  function saveCompany(company) {
    safeSave(STORAGE_KEYS.COMPANY, company);
  }

  function loadCatalog() {
    const raw = localStorage.getItem(STORAGE_KEYS.CATALOG);
    if (!raw) {
      safeSave(STORAGE_KEYS.CATALOG, DEFAULT_CATALOG);
      return structuredClone(DEFAULT_CATALOG);
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : structuredClone(DEFAULT_CATALOG);
    } catch (_) {
      return structuredClone(DEFAULT_CATALOG);
    }
  }

  function saveCatalog(catalog) {
    safeSave(STORAGE_KEYS.CATALOG, catalog);
  }

  function loadHistory() {
    const list = safeParse(STORAGE_KEYS.HISTORY, []);
    return Array.isArray(list) ? list : [];
  }

  function saveHistory(history) {
    safeSave(STORAGE_KEYS.HISTORY, history);
  }

  function getNextQuoteNumber(historyList) {
    const year = new Date().getFullYear();
    const prefix = `QT-${year}-`;
    let maxSeq = Number(localStorage.getItem(STORAGE_KEYS.COUNTER) || "0");

    const list = Array.isArray(historyList) ? historyList : loadHistory();
    for (const q of list) {
      if (q && typeof q.quoteNumber === "string" && q.quoteNumber.startsWith(prefix)) {
        const tail = parseInt(q.quoteNumber.slice(prefix.length), 10);
        if (!isNaN(tail) && tail > maxSeq) {
          maxSeq = tail;
        }
      }
    }

    const nextSeq = maxSeq + 1;
    return `${prefix}${String(nextSeq).padStart(3, "0")}`;
  }

  function bumpQuoteCounterFromNumber(quoteNumber) {
    const year = new Date().getFullYear();
    const prefix = `QT-${year}-`;
    if (typeof quoteNumber === "string" && quoteNumber.startsWith(prefix)) {
      const num = parseInt(quoteNumber.slice(prefix.length), 10);
      if (!isNaN(num)) {
        const current = Number(localStorage.getItem(STORAGE_KEYS.COUNTER) || "0");
        if (num > current) {
          localStorage.setItem(STORAGE_KEYS.COUNTER, String(num));
        }
      }
    }
  }

  global.AppData = {
    DEFAULT_COMPANY,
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
  };
})(window);

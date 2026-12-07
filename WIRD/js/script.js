/* =========================================
   وِرد | WIRD
   Main JavaScript
========================================= */

"use strict";

/* إعدادات الموقع */
const CONFIG = {
  dataPath: "data/",
  quranApi: "https://api.alquran.cloud/v1",
  prayerApi: "https://api.aladhan.com/v1",
  storagePrefix: "wird_",
  defaultFontSize: 22
};

/* بيانات التشغيل */
const state = {
  currentPage: "home",
  quran: [],
  currentSurah: null,
  currentSurahNumber: 1,
  currentAyah: 1,
  azkar: [],
  duas: [],
  currentAzkarCategory: "",
  currentDuaCategory: "",
  tasbeehCount: 0,
  prayerTimes: null,
  installPrompt: null,
  fontSize: CONFIG.defaultFontSize
};

/* اختصارات */
const $ = (selector, root = document) =>
  root.querySelector(selector);

const $$ = (selector, root = document) =>
  [...root.querySelectorAll(selector)];

const byId = id => document.getElementById(id);

/* =========================================
   التخزين المحلي
========================================= */

function storageGet(key, fallback = null) {
  try {
    const value = localStorage.getItem(
      CONFIG.storagePrefix + key
    );

    return value === null ? fallback : JSON.parse(value);
  } catch (error) {
    console.warn(error);
    return fallback;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(
      CONFIG.storagePrefix + key,
      JSON.stringify(value)
    );

    return true;
  } catch (error) {
    console.warn(error);
    toast("تعذر حفظ البيانات.");
    return false;
  }
}

function formatDate(date = new Date()) {
  return date.toLocaleDateString("en-CA");
}

function arabicDate(date = new Date()) {
  return date.toLocaleDateString("ar-EG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function makeElement(tag, className = "", content = "") {
  const element = document.createElement(tag);

  if (className) element.className = className;

  if (content !== undefined) {
    element.textContent = content;
  }

  return element;
}

async function fetchJSON(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("فشل تحميل البيانات");
  }

  return response.json();
}

function toast(message) {
  const element = byId("toast");

  if (!element) return;

  element.textContent = message;
  element.classList.add("show");

  clearTimeout(toast.timer);

  toast.timer = setTimeout(() => {
    element.classList.remove("show");
  }, 2500);
}

/* =========================================
   تشغيل الموقع
========================================= */

document.addEventListener("DOMContentLoaded", init);

async function init() {
  showTodayDate();

  setupNavigation();
  setupMenu();
  setupDailyTasks();
  setupTheme();
  setupQuranControls();
  setupTasbeeh();
  setupPrayer();
  setupSettings();
  setupNotifications();
  setupInstallation();

  setupAzkarSearch();
  setupDuasSearch();
  setupFavoritesSearch();

  restoreFontSize();
  restoreTasbeeh();

  updateLastReading();

  await Promise.allSettled([
    loadQuran(),
    loadAzkar(),
    loadDuas()
  ]);

  showFavorites();
  showTasbeehHistory();
  updateDailyProgress();
  updateStatistics();

  setupServiceWorker();

  window.addEventListener("online", () => {
    toast("عاد الاتصال بالإنترنت.");
  });

  window.addEventListener("offline", () => {
    toast("أنت الآن بدون اتصال بالإنترنت.");
  });
}

function showTodayDate() {
  const element = byId("todayDate");

  if (element) {
    element.textContent = arabicDate();
  }
}

/* =========================================
   التنقل بين الصفحات
========================================= */

function openPage(pageName) {
  const pages = [
    "home",
    "quran",
    "azkar",
    "duas",
    "tasbeeh",
    "prayer",
    "favorites",
    "progress",
    "settings"
  ];

  if (!pages.includes(pageName)) return;

  state.currentPage = pageName;

  const home = byId("homeContent");

  if (home) {
    home.classList.toggle("hidden", pageName !== "home");
  }

  $$(".content-page").forEach(page => {
    page.classList.add("hidden");
  });

  if (pageName !== "home") {
    byId(pageName + "Page")?.classList.remove("hidden");
  }

  $$(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageName ||
      (pageName === "home" &&
        button.hasAttribute("data-home"))
    );
  });

  if (pageName === "favorites") showFavorites();

  if (pageName === "progress") updateStatistics();

  if (pageName === "tasbeeh") showTasbeehHistory();

  if (pageName === "prayer" && !state.prayerTimes) {
    loadPrayerTimes();
  }

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

function setupNavigation() {
  $$("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      openPage(button.dataset.page);
    });
  });

  $$("[data-back], [data-home]").forEach(button => {
    button.addEventListener("click", () => {
      openPage("home");
    });
  });
}

function setupMenu() {
  byId("menuButton")?.addEventListener("click", () => {
    openPage("settings");
  });
}

/* =========================================
   القرآن الكريم
========================================= */
function openQuranDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("WIRD_Quran", 1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains("surahs")) {
        db.createObjectStore("surahs");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveQuranData(key, data) {
  const db = await openQuranDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction("surahs", "readwrite");

    transaction.objectStore("surahs").put(data, key);

    transaction.oncomplete = () => {
      db.close();
      resolve();
    };

    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

async function getQuranData(key) {
  const db = await openQuranDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction("surahs", "readonly");
    const request = transaction.objectStore("surahs").get(key);

    request.onsuccess = () => {
      db.close();
      resolve(request.result);
    };

    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function loadQuran() {
  const list = byId("surahList");

  if (!list) return;

  list.innerHTML =
    '<p class="loading-message">جاري تحميل السور...</p>';

  try {
    let surahs = await getQuranData("quranSurahs");

    if (!Array.isArray(surahs) || surahs.length !== 114) {
      const result = await fetchJSON(
        `${CONFIG.quranApi}/surah`
      );

      surahs = result.data.map(surah => ({
        number: surah.number,
        name: surah.name,
        englishName: surah.englishName,
        revelationType: surah.revelationType,
        numberOfAyahs: surah.numberOfAyahs
      }));

      await saveQuranData("quranSurahs", surahs);
    }

    state.quran = surahs;

    renderSurahList();

    if (navigator.onLine) {
      preloadAllSurahs(surahs);
    }

  } catch (error) {
    console.error(error);

    list.innerHTML =
      '<p class="error-message">تعذر تحميل قائمة القرآن.</p>';
  }
}

async function preloadAllSurahs(surahs) {
  let downloaded = 0;

  for (const surah of surahs) {
    try {
      const cached = await getQuranData(`surah_${surah.number}`);

      if (cached?.ayahs?.length) {
        downloaded++;
        continue;
      }

      const result = await fetchJSON(
        `${CONFIG.quranApi}/surah/${surah.number}/quran-uthmani`
      );

      await saveQuranData(
        `surah_${surah.number}`,
        result.data
      );

      downloaded++;

    } catch (error) {
      console.error(
        `تعذر تحميل السورة رقم ${surah.number}`,
        error
      );
    }
  }

  if (downloaded === 114) {
    toast("تم تحميل القرآن بالكامل وأصبح متاحًا دون إنترنت.");
  } else {
    console.log(`تم حفظ ${downloaded} من 114 سورة.`);
  }
}

function renderSurahList() {
  const list = byId("surahList");

  if (!list) return;

  list.innerHTML = "";

  state.quran.forEach(surah => {
    const button = makeElement("button", "surah-item");

    button.dataset.number = surah.number;

    const name = makeElement(
      "strong",
      "",
      `${surah.number}. ${surah.name}`
    );

    const details = makeElement(
      "small",
      "",
      `${surah.numberOfAyahs} آية • ${
        surah.revelationType === "Meccan" ? "مكية" : "مدنية"
      }`
    );

    button.append(name, details);

    button.addEventListener("click", () => {
      loadSurah(surah.number);
    });

    list.appendChild(button);
  });

  filterSurahs();
}

async function loadSurah(number) {
  const reader = byId("quranReader");
  const list = byId("surahList");

  if (!reader) return;

  try {
    let data = await getQuranData(`surah_${number}`);

    if (!data?.ayahs?.length) {
      if (!navigator.onLine) {
        toast("هذه السورة لم يتم تحميلها بعد.");
        return;
      }

      toast("جاري تحميل السورة...");

      const result = await fetchJSON(
        `${CONFIG.quranApi}/surah/${number}/quran-uthmani`
      );

      data = result.data;

      await saveQuranData(`surah_${number}`, data);
    }

    state.currentSurah = data;
    state.currentSurahNumber = number;

    renderSurah(data);

    list?.classList.add("hidden");
    reader.classList.remove("hidden");

    reader.scrollIntoView({
      behavior: "smooth"
    });

  } catch (error) {
    console.error(error);
    toast("تعذر تحميل السورة.");
  }
}

function renderSurah(surah) {
  const title = byId("surahTitle");
  const list = byId("ayahList");
  const basmala = byId("quranBasmala");

  if (!title || !list) return;

  title.textContent = surah.name;
  list.innerHTML = "";

  // إظهار البسملة بشكل منفصل عن الآيات
  if (basmala) {
    basmala.classList.toggle(
      "hidden",
      surah.number === 1 || surah.number === 9
    );
  }

  // عرض الآيات كنص قرآني متصل
  const passage = makeElement("p", "ayah-passage");

  surah.ayahs.forEach(ayah => {
    if (ayah.numberInSurah === 1) console.log(surah.number, JSON.stringify(ayah.text));
    const verse = makeElement("span", "ayah");

    let ayahText = ayah.text;
if (
  ayah.numberInSurah === 1 &&
  surah.number !== 1 &&
  surah.number !== 9
) {
  ayahText = ayahText.replace(
    /^بِسْمِ\s+ٱ?للَّهِ\s+ٱلرَّحْمَٰنِ\s+ٱلرَّحِيمِ\s*/u,
    ""
  );
}
verse.innerHTML = `${ayahText} <span class="ayah-number">﴿${ayah.numberInSurah}﴾</span> `;

    verse.setAttribute("role", "button");
    verse.setAttribute("tabindex", "0");
    verse.setAttribute(
      "aria-label",
      `نسخ الآية ${ayah.numberInSurah}`
    );

    const copyAyah = () => {
      copyText(ayah.text);
    };

    verse.addEventListener("click", copyAyah);

    verse.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        copyAyah();
      }
    });

    passage.appendChild(verse);
  });

  list.appendChild(passage);

  list.style.fontSize = `${state.fontSize}px`;

  state.currentAyah = 1;

  saveReadingPosition(surah.number, 1);
}

function closeQuranReader() {
  byId("quranReader")?.classList.add("hidden");
  byId("surahList")?.classList.remove("hidden");
}

function setupQuranControls() {
  byId("closeReader")?.addEventListener(
    "click",
    closeQuranReader
  );

  byId("quranSearch")?.addEventListener(
    "input",
    filterSurahs
  );

  byId("increaseFont")?.addEventListener("click", () => {
    changeFontSize(2);
  });

  byId("decreaseFont")?.addEventListener("click", () => {
    changeFontSize(-2);
  });

  byId("resetFont")?.addEventListener("click", () => {
    state.fontSize = CONFIG.defaultFontSize;

    applyFontSize();

    storageSet("fontSize", state.fontSize);
  });

  byId("saveReading")?.addEventListener("click", () => {
    if (!state.currentSurah) return;

    saveReadingPosition(
      state.currentSurahNumber,
      state.currentAyah
    );

    toast("تم حفظ موضع القراءة.");
  });

  byId("continueReading")?.addEventListener(
    "click",
    continueReading
  );

  byId("previousSurah")?.addEventListener("click", () => {
    if (state.currentSurahNumber > 1) {
      loadSurah(state.currentSurahNumber - 1);
    }
  });

  byId("nextSurah")?.addEventListener("click", () => {
    if (state.currentSurahNumber < 114) {
      loadSurah(state.currentSurahNumber + 1);
    }
  });
}

function filterSurahs() {
  const query = (
    byId("quranSearch")?.value || ""
  ).trim().toLowerCase();

  $$(".surah-item").forEach(button => {
    button.classList.toggle(
      "hidden",
      !button.textContent.toLowerCase().includes(query)
    );
  });
}

function changeFontSize(amount) {
  state.fontSize = Math.max(
    16,
    Math.min(40, state.fontSize + amount)
  );

  applyFontSize();

  storageSet("fontSize", state.fontSize);
}

function applyFontSize() {
  const list = byId("ayahList");

  if (list) {
    list.style.fontSize = `${state.fontSize}px`;
  }

  const setting = byId("fontSizeSetting");

  if (setting) {
    setting.value = String(state.fontSize);
  }
}

function restoreFontSize() {
  state.fontSize = Number(
    storageGet("fontSize", CONFIG.defaultFontSize)
  );

  applyFontSize();
}

function saveReadingPosition(surah, ayah) {
  storageSet("lastReading", {
    surah,
    ayah,
    date: formatDate()
  });

  updateLastReading();
}

function updateLastReading() {
  const element = byId("lastReadingText");

  if (!element) return;

  const saved = storageGet("lastReading");

  if (!saved) {
    element.textContent = "لم تبدأ القراءة بعد";
    return;
  }

  const surah = state.quran.find(
    item => item.number === saved.surah
  );

  element.textContent =
    `${surah?.name || `السورة ${saved.surah}`} - الآية ${saved.ayah}`;
}

function continueReading() {
  const saved = storageGet("lastReading");

  if (!saved) {
    return toast("لم يتم حفظ موضع قراءة بعد.");
  }

  loadSurah(saved.surah);
}

/* =========================================
   الأذكار
========================================= */
async function loadAzkar() {
  const box = byId("azkarCategories");

  if (!box) return;

  try {
    const data = await fetchJSON(
      CONFIG.dataPath + "azkar.json"
    );

    if (!Array.isArray(data)) {
      throw new Error("ملف الأذكار غير صالح");
    }

    state.azkar = data;

    // تحديث النسخة المحفوظة
    storageSet("azkarData", data);

    renderAzkarCategories();

  } catch (error) {
    console.error("خطأ تحميل الأذكار:", error);

    state.azkar = storageGet("azkarData", []);

    if (state.azkar.length) {
      renderAzkarCategories();
    } else {
      box.innerHTML =
        '<p class="error-message">تعذر تحميل الأذكار.</p>';
    }
  }
}

function renderAzkarCategories() {
  const box = byId("azkarCategories");

  if (!box) return;

  box.innerHTML = "";

  const categories = [
    ...new Set(
      state.azkar.map(item => item.category).filter(Boolean)
    )
  ];

  categories.forEach(category => {
    const button = makeElement(
      "button",
      "category-button",
      category
    );

    button.classList.toggle(
      "active",
      category === state.currentAzkarCategory
    );

    button.addEventListener("click", () => {
      state.currentAzkarCategory = category;

      renderAzkarCategories();
      renderAzkarItems(category);
    });

    box.appendChild(button);
  });

  if (!categories.length) {
    box.innerHTML =
      '<p class="empty-message">لا توجد أقسام أذكار.</p>';
  }
}

function renderAzkarItems(category) {
  const box = byId("azkarItems");

  if (!box) return;

  box.innerHTML = "";

  const items = state.azkar.filter(
    item => item.category === category
  );

  if (!items.length) {
    box.innerHTML =
      '<p class="empty-message">لا توجد أذكار في هذا القسم.</p>';
    return;
  }

  items.forEach(item => {
    box.appendChild(
      createContentCard(item, "azkar")
    );
  });
}

function setupAzkarSearch() {
  byId("azkarSearch")?.addEventListener("input", event => {
    const query = event.target.value.trim();

    const box = byId("azkarItems");
    const categories = byId("azkarCategories");

    if (!box) return;

    if (!query) {
      categories?.classList.remove("hidden");
      box.innerHTML = "";
      return;
    }

    categories?.classList.add("hidden");

    const results = state.azkar.filter(item =>
      String(item.text || "").includes(query) ||
      String(item.category || "").includes(query)
    );

    box.innerHTML = "";

    if (!results.length) {
      box.innerHTML =
        '<p class="empty-message">لا توجد نتائج.</p>';
      return;
    }

    results.forEach(item => {
      box.appendChild(createContentCard(item, "azkar"));
    });
  });
}

function renderAzkarItems(category) {
  const box = byId("azkarItems");

  if (!box) return;

  box.innerHTML = "";

  const items = state.azkar.filter(
    item => item.category === category
  );

  if (!items.length) {
    box.innerHTML =
      '<p class="empty-message">لا توجد أذكار في هذا القسم.</p>';
    return;
  }

  items.forEach(item => {
    box.appendChild(
      createContentCard(item, "azkar")
    );
  });
}

function setupAzkarSearch() {
  byId("azkarSearch")?.addEventListener("input", event => {
    const query = event.target.value.trim();

    const box = byId("azkarItems");
    const categories = byId("azkarCategories");

    if (!box) return;

    if (!query) {
      categories?.classList.remove("hidden");
      box.innerHTML = "";
      return;
    }

    categories?.classList.add("hidden");

    const results = state.azkar.filter(item =>
      String(item.text || "").includes(query) ||
      String(item.category || "").includes(query)
    );

    box.innerHTML = "";

    if (!results.length) {
      box.innerHTML =
        '<p class="empty-message">لا توجد نتائج.</p>';
      return;
    }

    results.forEach(item => {
      box.appendChild(createContentCard(item, "azkar"));
    });
  });
}

/* =========================================
   الأدعية
========================================= */
async function loadDuas() {
  const box = byId("duasCategories");

  if (!box) return;

  try {
    // تحميل الأدعية من ملف JSON مباشرة
    const data = await fetchJSON(
      CONFIG.dataPath + "duas.json"
    );

    if (!Array.isArray(data)) {
      throw new Error("ملف duas.json ليس مصفوفة JSON صحيحة");
    }

    state.duas = data;

    // تحديث النسخة المحفوظة
    storageSet("duasData", data);

    // عرض الأقسام
    renderDuaCategories();

    // عرض أول قسم تلقائيًا
    if (data.length > 0) {
      state.currentDuaCategory = data[0].category;
      renderDuaCategories();
      renderDuaItems(data[0].category);
    }

  } catch (error) {
    console.error("خطأ تحميل الأدعية:", error);

    box.innerHTML =
      '<p class="error-message">تعذر تحميل الأدعية. تأكدي من ملف duas.json.</p>';
  }
}

function renderDuaCategories() {
  const box = byId("duasCategories");

  if (!box) return;

  box.innerHTML = "";

  const categories = [
    ...new Set(
      state.duas.map(item => item.category).filter(Boolean)
    )
  ];

  categories.forEach(category => {
    const button = makeElement(
      "button",
      "category-button",
      category
    );

    button.classList.toggle(
      "active",
      category === state.currentDuaCategory
    );

    button.addEventListener("click", () => {
  state.currentDuaCategory = category;

  renderDuaCategories();
  renderDuaItems(category);

  requestAnimationFrame(() => {
    document.getElementById("duasItems")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  });
});
    box.appendChild(button);
  });

  if (!categories.length) {
    box.innerHTML =
      '<p class="empty-message">لا توجد أقسام أدعية.</p>';
  }
}

function renderDuaItems(category) {
  const box = byId("duasItems");

  if (!box) return;

  box.innerHTML = "";

  const items = state.duas.filter(
    item => item.category === category
  );

  if (!items.length) {
    box.innerHTML =
      '<p class="empty-message">لا توجد أدعية في هذا القسم.</p>';
    return;
  }

  items.forEach(item => {
    box.appendChild(createContentCard(item, "duas"));
  });
}

function setupDuasSearch() {
  byId("duasSearch")?.addEventListener("input", event => {
    const query = event.target.value.trim();

    const box = byId("duasItems");
    const categories = byId("duasCategories");

    if (!box) return;

    if (!query) {
      categories?.classList.remove("hidden");
      box.innerHTML = "";
      return;
    }

    categories?.classList.add("hidden");

    const results = state.duas.filter(item =>
      String(item.text || "").includes(query) ||
      String(item.category || "").includes(query) ||
      String(item.source || "").includes(query)
    );

    box.innerHTML = "";

    if (!results.length) {
      box.innerHTML =
        '<p class="empty-message">لا توجد نتائج.</p>';
      return;
    }

    results.forEach(item => {
      box.appendChild(createContentCard(item, "duas"));
    });
  });
}

/* =========================================
   بطاقات المحتوى والنسخ
========================================= */

function createContentCard(item, type) {
  const card = makeElement("article", "content-item");

  const content = makeElement(
    "p",
    "",
    String(item.text || "")
  );

  const source = makeElement(
    "small",
    "",
    [
      item.category,
      item.source,
      item.count ? `عدد التكرار: ${item.count}` : ""
    ].filter(Boolean).join(" • ")
  );

  const actions = makeElement("div", "item-actions");

  const copy = makeElement(
    "button",
    "small-action",
    "نسخ"
  );

  copy.type = "button";

  copy.addEventListener("click", () => {
    copyText(item.text);
  });

  const favorite = makeElement(
    "button",
    "small-action",
    "☆ إضافة للمفضلة"
  );

  favorite.type = "button";

  favorite.addEventListener("click", () => {
    saveFavorite({
      text: item.text,
      source: item.source || item.category || "",
      category: item.category || "",
      type
    });
  });

  actions.append(copy, favorite);

  card.append(content, source, actions);

  if (type === "azkar" && Number(item.count) > 1) {
    let remainingCount = Number(item.count);

    const repeat = makeElement("div", "item-repeat");

    const remaining = makeElement(
      "span",
      "",
      `المتبقي: ${remainingCount}`
    );

    const done = makeElement(
      "button",
      "repeat-button",
      "تم الذكر"
    );

    done.type = "button";

    done.addEventListener("click", () => {
      if (remainingCount > 0) remainingCount--;

      remaining.textContent =
        `المتبقي: ${remainingCount}`;

      if (remainingCount === 0) {
        done.disabled = true;
        done.textContent = "اكتمل";

        toast("تقبل الله منك.");
      }
    });

    repeat.append(remaining, done);

    card.appendChild(repeat);
  }

  return card;
}

async function copyText(value) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(String(value));
    } else {
      const area = makeElement("textarea");

      area.value = String(value);
      area.style.position = "fixed";
      area.style.opacity = "0";

      document.body.appendChild(area);

      area.select();

      const copied = document.execCommand("copy");

      area.remove();

      if (!copied) {
        throw new Error("تعذر النسخ");
      }
    }

    toast("تم النسخ بنجاح.");
  } catch (error) {
    console.error(error);
    toast("تعذر النسخ.");
  }
}

/* =========================================
   المفضلة
========================================= */

function getFavorites() {
  return storageGet("favorites", []);
}

function saveFavorite(item) {
  const favorites = getFavorites();

  const exists = favorites.some(favorite =>
    favorite.text === item.text &&
    favorite.source === item.source
  );

  if (exists) {
    toast("العنصر موجود في المفضلة بالفعل.");
    return;
  }

  favorites.push({
    ...item,
    id: Date.now()
  });

  storageSet("favorites", favorites);

  showFavorites();

  toast("تمت الإضافة للمفضلة.");
}

function removeFavorite(id) {
  const favorites = getFavorites().filter(
    item => item.id !== id
  );

  storageSet("favorites", favorites);

  showFavorites();

  toast("تم الحذف من المفضلة.");
}

function showFavorites() {
  const box = byId("favoritesItems");

  if (!box) return;

  const favorites = getFavorites();

  box.innerHTML = "";

  if (!favorites.length) {
    box.innerHTML =
      '<p class="empty-message">لم تضيفي أي عناصر للمفضلة بعد.</p>';
    return;
  }

  favorites.forEach(item => {
    const card = makeElement("article", "content-item");

    const content = makeElement(
      "p",
      "",
      String(item.text || "")
    );

    const source = makeElement(
      "small",
      "",
      item.source || item.category || ""
    );

    const actions = makeElement("div", "item-actions");

    const copy = makeElement(
      "button",
      "small-action",
      "نسخ"
    );

    copy.type = "button";

    copy.addEventListener("click", () => {
      copyText(item.text);
    });

    const remove = makeElement(
      "button",
      "small-action",
      "حذف"
    );

    remove.type = "button";

    remove.addEventListener("click", () => {
      removeFavorite(item.id);
    });

    actions.append(copy, remove);
    card.append(content, source, actions);

    box.appendChild(card);
  });

  filterFavorites();
}

function setupFavoritesSearch() {
  byId("favoritesSearch")?.addEventListener(
    "input",
    filterFavorites
  );
}

function filterFavorites() {
  const query = (
    byId("favoritesSearch")?.value || ""
  ).trim().toLowerCase();

  $$(".content-item", byId("favoritesItems") || document)
    .forEach(card => {
      card.classList.toggle(
        "hidden",
        !card.textContent.toLowerCase().includes(query)
      );
    });
}

/* =========================================
   المهام اليومية
========================================= */

function setupDailyTasks() {
  const tasks = $$(".task-item input");

  tasks.forEach((input, index) => {
    input.checked = Boolean(
      storageGet(`dailyTask_${formatDate()}_${index}`, false)
    );

    input.addEventListener("change", () => {
      storageSet(
        `dailyTask_${formatDate()}_${index}`,
        input.checked
      );

      updateDailyProgress();
      updateStatistics();
    });
  });

  updateDailyProgress();
}

function updateDailyProgress() {
  const tasks = $$(".task-item input");

  const completed = tasks.filter(
    input => input.checked
  ).length;

  const total = tasks.length;

  const percentage = total
    ? Math.round((completed / total) * 100)
    : 0;

  const text = byId("dailyProgressText");
  const progress = byId("dailyProgress");

  if (text) {
    text.textContent = `${completed} من ${total}`;
  }

  if (progress) {
    progress.style.width = `${percentage}%`;
    progress.setAttribute("aria-valuenow", percentage);
  }

  storageSet("dailyTasksDate", formatDate());
}

/* =========================================
   الوضع الليلي
========================================= */

function setupTheme() {
  const savedTheme = storageGet("darkMode", false);

  applyTheme(savedTheme);

  byId("themeToggle")?.addEventListener(
    "click",
    toggleTheme
  );

  byId("darkModeSetting")?.addEventListener(
    "change",
    event => {
      applyTheme(event.target.checked);
    }
  );
}

function applyTheme(enabled) {
  document.body.classList.toggle("dark-mode", enabled);
  document.documentElement.classList.toggle(
    "dark-mode",
    enabled
  );

  storageSet("darkMode", enabled);

  const toggle = byId("darkModeSetting");

  if (toggle) {
    toggle.checked = enabled;
  }

  const icon = byId("themeIcon");

  if (icon) {
    icon.textContent = enabled ? "☀" : "☾";
  }
}

function toggleTheme() {
  const enabled = !document.body.classList.contains(
    "dark-mode"
  );

  applyTheme(enabled);
}

/* =========================================
   المسبحة الإلكترونية
========================================= */

function setupTasbeeh() {
  const options = byId("tasbeehOptions");

  options?.addEventListener("click", (event) => {
    const button = event.target.closest(".zekr-option");

    if (!button) return;

    // إزالة التحديد من كل الأذكار
    options.querySelectorAll(".zekr-option").forEach((item) => {
        item.classList.remove("active");
    });

    // تحديد الذكر المختار
    button.classList.add("active");

    // عرض الذكر الجديد
    const name = button.dataset.zekr || button.textContent.trim();

    const selectedZekr = byId("selectedZekr");

    if (selectedZekr) {
        selectedZekr.textContent = name;
    }

    // تصفير العداد عند تغيير الذكر
    state.tasbeehCount = 0;

    storageSet("tasbeehCount", 0);

    updateTasbeehDisplay();
});

  byId("tasbeehButton")?.addEventListener(
    "click",
    incrementTasbeeh
  );

  byId("undoTasbeeh")?.addEventListener(
    "click",
    undoTasbeeh
  );

  byId("resetTasbeeh")?.addEventListener(
    "click",
    resetTasbeeh
  );

  byId("saveTasbeeh")?.addEventListener(
    "click",
    saveTasbeehSession
  );

  byId("tasbeehTarget")?.addEventListener(
    "change",
    updateTasbeehDisplay
  );

  updateTasbeehDisplay();
}

function incrementTasbeeh() {
  state.tasbeehCount++;

  storageSet("tasbeehCount", state.tasbeehCount);

  updateTasbeehDisplay();

  if (storageGet("vibration", true) && navigator.vibrate) {
    navigator.vibrate(25);
  }

  const target = Number(
    byId("tasbeehTarget")?.value || 33
  );

  if (state.tasbeehCount === target) {
    toast("أحسنتِ، وصلتي للعدد المحدد.");
  }
}

function undoTasbeeh() {
  if (state.tasbeehCount > 0) {
    state.tasbeehCount--;

    storageSet("tasbeehCount", state.tasbeehCount);

    updateTasbeehDisplay();
  }
}

function resetTasbeeh() {
  state.tasbeehCount = 0;

  storageSet("tasbeehCount", 0);

  updateTasbeehDisplay();

  toast("تم تصفير العداد.");
}

function restoreTasbeeh() {
  state.tasbeehCount = Number(
    storageGet("tasbeehCount", 0)
  );

  updateTasbeehDisplay();
}

function updateTasbeehDisplay() {
  const counter = byId("tasbeehCounter");
  const targetElement = byId("tasbeehTarget");
  const progress = byId("tasbeehProgress");

  const target = Number(targetElement?.value || 33);

  if (counter) {
    counter.textContent = state.tasbeehCount;
  }

  if (progress) {
    const percentage = target > 0
      ? Math.min(
          100,
          (state.tasbeehCount / target) * 100
        )
      : 0;

    progress.style.width = `${percentage}%`;
  }
}

function saveTasbeehSession() {
  if (state.tasbeehCount === 0) {
    toast("ابدئي التسبيح أولاً.");
    return;
  }

  const options = byId("tasbeehOptions");

  const activeOption = options?.querySelector(
    ".zekr-option.active"
  );

  const zekr =
    activeOption?.dataset.zekr ||
    activeOption?.textContent.trim() ||
    "تسبيح";

  const history = storageGet("tasbeehHistory", []);

  history.unshift({
    zekr: zekr,
    count: state.tasbeehCount,
    date: formatDate(),
    time: new Date().toLocaleTimeString("ar-EG", {
      hour: "2-digit",
      minute: "2-digit"
    })
  });

  storageSet("tasbeehHistory", history.slice(0, 50));

  storageSet(
    "totalTasbeeh",
    Number(storageGet("totalTasbeeh", 0)) +
      state.tasbeehCount
  );

  state.tasbeehCount = 0;

  storageSet("tasbeehCount", 0);

  updateTasbeehDisplay();
  showTasbeehHistory();
  updateStatistics();

  toast("تم حفظ جلسة التسبيح بنجاح.");
}
  
function showTasbeehHistory() {
  const box = byId("tasbeehHistory");

  if (!box) return;

  const history = storageGet("tasbeehHistory", []);

  box.innerHTML = "";

  if (!history.length) {
    box.innerHTML =
      '<p class="empty-message">لا توجد جلسات تسبيح محفوظة.</p>';
    return;
  }
  history.forEach(session => {
    const item = makeElement("div", "history-item");

    const name = makeElement(
      "strong",
      "",
      session.zekr
    );

    const details = makeElement(
      "small",
      "",
      `${session.count} مرة • ${session.date} • ${session.time}`
    );

    item.append(name, details);

    box.appendChild(item);
  });
}

/* =========================================
   مواقيت الصلاة
========================================= */
function setupPrayer() {
  byId("getPrayerTimes")?.addEventListener(
    "click",
    loadPrayerTimes
  );

  byId("useMyLocation")?.addEventListener(
    "click",
    getPrayerTimesByLocation
  );

  const city = byId("prayerCity");
  const country = byId("prayerCountry");

  if (city && !city.value) {
    city.value = storageGet("prayerCity", "القاهرة");
  }

  if (country && !country.value) {
    country.value = storageGet("prayerCountry", "Egypt");
  }
}

async function loadPrayerTimes() {
  const city = byId("prayerCity")?.value.trim();
  const country = byId("prayerCountry")?.value.trim();

  if (!city || !country) {
    toast("اكتبي المدينة والدولة أولاً.");
    return;
  }

  storageSet("prayerCity", city);
  storageSet("prayerCountry", country);

  const box = byId("prayerTimes");

  if (box) {
    box.innerHTML =
      '<p class="loading-message">جاري تحميل مواقيت الصلاة...</p>';
  }

  try {
    const date = new Date();

    const dateString = [
      String(date.getDate()).padStart(2, "0"),
      String(date.getMonth() + 1).padStart(2, "0"),
      date.getFullYear()
    ].join("-");

    const url =
      `${CONFIG.prayerApi}/timingsByCity/${dateString}` +
      `?city=${encodeURIComponent(city)}` +
      `&country=${encodeURIComponent(country)}` +
      "&method=5";

    const result = await fetchJSON(url);

    if (result.code !== 200 || !result.data?.timings) {
      throw new Error("بيانات المواقيت غير متاحة");
    }

    state.prayerTimes = result.data.timings;

    renderPrayerTimes(result.data);

    toast("تم تحديث مواقيت الصلاة.");

  } catch (error) {
    console.error(error);

    if (box) {
      box.innerHTML =
        '<p class="error-message">تعذر تحميل المواقيت. تحققي من اسم المدينة والإنترنت.</p>';
    }
  }
}

function renderPrayerTimes(data) {
  const box = byId("prayerTimes");

  if (!box) return;

  const timings = data.timings;

  const prayerNames = {
    Fajr: "الفجر",
    Sunrise: "الشروق",
    Dhuhr: "الظهر",
    Asr: "العصر",
    Maghrib: "المغرب",
    Isha: "العشاء"
  };

  box.innerHTML = "";

  Object.entries(prayerNames).forEach(([key, name]) => {
    const item = makeElement("div", "prayer-time-item");

    const prayerName = makeElement(
      "span",
      "",
      name
    );

    const time = makeElement(
      "strong",
      "",
      formatPrayerTime(timings[key])
    );

    item.append(prayerName, time);

    box.appendChild(item);
  });

  const dateElement = byId("prayerDate");

  if (dateElement && data.date?.readable) {
    dateElement.textContent = data.date.readable;
  }

  updateNextPrayer(timings, prayerNames);
}

function formatPrayerTime(value) {
  if (!value) return "--:--";

  const clean = String(value).split(" ")[0];

  const parts = clean.split(":");

  if (parts.length < 2) return clean;

  let hour = Number(parts[0]);
  const minute = parts[1];

  const period = hour >= 12 ? "م" : "ص";

  hour = hour % 12 || 12;

  return `${hour}:${minute} ${period}`;
}

function updateNextPrayer(timings, names) {
  const prayerKeys = [
    "Fajr",
    "Dhuhr",
    "Asr",
    "Maghrib",
    "Isha"
  ];

  const now = new Date();

  let next = null;

  for (const key of prayerKeys) {
    const [hour, minute] = timings[key]
      .split(" ")[0]
      .split(":")
      .map(Number);

    const prayerDate = new Date();

    prayerDate.setHours(hour, minute, 0, 0);

    if (prayerDate > now) {
      next = {
        name: names[key],
        time: formatPrayerTime(timings[key])
      };

      break;
    }
  }

  if (!next) {
    next = {
      name: "الفجر",
      time: formatPrayerTime(timings.Fajr)
    };
  }

  const nameElement = byId("nextPrayerName");
  const timeElement = byId("nextPrayerTime");

  if (nameElement) nameElement.textContent = next.name;
  if (timeElement) timeElement.textContent = next.time;
}

function getPrayerTimesByLocation() {
  if (!navigator.geolocation) {
    toast("المتصفح لا يدعم تحديد الموقع.");
    return;
  }

  toast("جاري تحديد موقعك...");

  navigator.geolocation.getCurrentPosition(
    async position => {
      const { latitude, longitude } = position.coords;

      const box = byId("prayerTimes");

      if (box) {
        box.innerHTML =
          '<p class="loading-message">جاري حساب المواقيت...</p>';
      }

      try {
        const timestamp = Math.floor(Date.now() / 1000);

        const url =
          `${CONFIG.prayerApi}/timings/${timestamp}` +
          `?latitude=${latitude}` +
          `&longitude=${longitude}` +
          "&method=5";

        const result = await fetchJSON(url);

        if (!result.data?.timings) {
          throw new Error("تعذر جلب المواقيت");
        }

        state.prayerTimes = result.data.timings;

        renderPrayerTimes(result.data);

        toast("تم تحديد المواقيت حسب موقعك.");

      } catch (error) {
        console.error(error);
        toast("تعذر تحميل مواقيت الصلاة.");
      }
    },
    () => {
      toast("لم يتم السماح بتحديد الموقع.");
    },
    {
      enableHighAccuracy: false,
      timeout: 10000
    }
  );
}
/* =========================================
   الإعدادات
========================================= */

function setupSettings() {
  const fontSetting = byId("fontSizeSetting");

  if (fontSetting) {
    fontSetting.value = String(state.fontSize);

    fontSetting.addEventListener("input", () => {
      state.fontSize = Number(fontSetting.value);

      applyFontSize();

      storageSet("fontSize", state.fontSize);
    });
  }

  const vibration = byId("vibrationSetting");

  if (vibration) {
    vibration.checked = storageGet("vibration", true);

    vibration.addEventListener("change", () => {
      storageSet("vibration", vibration.checked);
    });
  }

  const sound = byId("soundSetting");

  if (sound) {
    sound.checked = storageGet("sound", false);

    sound.addEventListener("change", () => {
      storageSet("sound", sound.checked);
    });
  }

  byId("clearCacheButton")?.addEventListener(
    "click",
    clearWebsiteCache
  );
}

async function clearWebsiteCache() {
  try {
    const keys = Object.keys(localStorage).filter(
      key => key.startsWith(CONFIG.storagePrefix)
    );

    keys.forEach(key => localStorage.removeItem(key));

    if ("caches" in window) {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(name => name.startsWith("wird-"))
          .map(name => caches.delete(name))
      );
    }

    toast("تم مسح البيانات المحفوظة.");

    setTimeout(() => {
      window.location.reload();
    }, 1000);

  } catch (error) {
    console.error(error);
    toast("تعذر مسح البيانات.");
  }
}

/* =========================================
   الإشعارات
========================================= */

function setupNotifications() {
  const button = byId("enableNotifications");

  if (!button) return;

  if (!("Notification" in window)) {
    button.disabled = true;
    return;
  }

  button.addEventListener("change", async () => {
    if (!button.checked) {
      toast("تم إيقاف إعداد الإشعارات.");
      return;
    }

    const permission = await Notification.requestPermission();

    if (permission === "granted") {
      toast("تم السماح بالإشعارات.");
    } else {
      button.checked = false;
      toast("لم يتم السماح بالإشعارات.");
    }
  });

  button.checked = Notification.permission === "granted";
}

/* =========================================
   تثبيت الموقع
========================================= */
function setupInstallation() {
  const button = byId("installButton");
  const installBtn = byId("installAppBtn");

  const isInstalled =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (isInstalled) {
    if (button) button.hidden = true;
    if (installBtn) installBtn.hidden = true;
    return;
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();

    state.installPrompt = event;

    if (button) button.hidden = false;
    if (installBtn) installBtn.hidden = false;
  });

  async function installApp() {
    if (!state.installPrompt) {
      toast("يمكنك تثبيت الموقع من قائمة المتصفح.");
      return;
    }

    state.installPrompt.prompt();

    const result = await state.installPrompt.userChoice;

    state.installPrompt = null;

    if (result.outcome === "accepted") {
      if (button) button.hidden = true;
      if (installBtn) installBtn.hidden = true;
    }
  }

  button?.addEventListener("click", installApp);
  installBtn?.addEventListener("click", installApp);

  window.addEventListener("appinstalled", () => {
    state.installPrompt = null;

    if (button) button.hidden = true;
    if (installBtn) installBtn.hidden = true;

    toast("تم تثبيت وِرد بنجاح.");
  });
}
/* =========================================
   الإحصائيات والتقدم
========================================= */

function updateStatistics() {
  const tasks = $$(".task-item input");

  const completed = tasks.filter(
    input => input.checked
  ).length;

  const completedTasksElement = byId("completedTasks");

  if (completedTasksElement) {
    completedTasksElement.textContent = completed;
  }

  const totalTasbeehElement = byId("totalTasbeeh");

  if (totalTasbeehElement) {
    totalTasbeehElement.textContent =
      Number(storageGet("totalTasbeeh", 0)) +
      Number(storageGet("tasbeehCount", 0));
  }

  const completedDaysElement = byId("completedDays");

  if (completedDaysElement) {
    const days = storageGet("completedDays", []);

    const today = formatDate();

    if (
      completed === tasks.length &&
      tasks.length > 0 &&
      !days.includes(today)
    ) {
      days.push(today);

      storageSet("completedDays", days);
    }

    completedDaysElement.textContent = days.length;
  }

  renderDailyHistory();
}

function renderDailyHistory() {
  const box = byId("dailyHistory");

  if (!box) return;

  const days = storageGet("completedDays", []);

  box.innerHTML = "";

  if (!days.length) {
    box.innerHTML =
      '<p class="empty-message">ابدئي بإنجاز مهامك اليومية لعرض تقدمك هنا.</p>';
    return;
  }

  [...days].reverse().forEach(day => {
    const item = makeElement(
      "div",
      "history-item",
      `✓ ${day}`
    );

    box.appendChild(item);
  });
}

/* =========================================
   Service Worker
========================================= */
function setupServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  if (
    location.protocol !== "https:" &&
    location.hostname !== "localhost" &&
    location.hostname !== "127.0.0.1"
  ) {
    return;
  }

  navigator.serviceWorker
    .register("./sw.js")
    .then(registration => {
      console.log("WIRD Service Worker:", registration.scope);
    })
    .catch(error => {
      console.error("Service Worker Error:", error);
    });
}

let deferredPrompt = null;

const installBtn = document.getElementById("installAppBtn");

function isAppInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

if (isAppInstalled() && installBtn) {
  installBtn.style.display = "none";
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredPrompt = event;
});

installBtn?.addEventListener("click", async () => {
  if (isAppInstalled()) {
    installBtn.style.display = "none";
    return;
  }

  if (!deferredPrompt) {
    alert("يمكنك تثبيت الموقع من قائمة المتصفح واختيار إضافة إلى الشاشة الرئيسية.");
    return;
  }

  deferredPrompt.prompt();

  const result = await deferredPrompt.userChoice;

  if (result.outcome === "accepted") {
    installBtn.style.display = "none";
  }

  deferredPrompt = null;
});

window.addEventListener("appinstalled", () => {
  deferredPrompt = null;

  if (installBtn) {
    installBtn.style.display = "none";
  }
});
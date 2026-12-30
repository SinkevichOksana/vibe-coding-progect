// Проверка сайта перед мёржем: форма заявки, фото и внутренние ссылки.
// Файлы сайта только читает, ничего в них не меняет.
// Запуск из корня проекта: node .github/proverki/proverka_sayta.js
// Можно указать другую папку с сайтом: node .github/proverki/proverka_sayta.js ПАПКА

const fs = require('fs');
const path = require('path');

const papka = path.resolve(process.argv[2] || '.');
const STRANITSY = ['index.html', 'spasibo.html'];

// Метки в теге <form>: без них заявки не приходят.
const METKI_FORMY = {
  'name': 'zayavka',
  'data-netlify': 'true',
  'netlify-honeypot': 'bot-field',
  'enctype': 'multipart/form-data',
  'action': '/spasibo.html',
};

// Поля, которые попадают в письмо с заявкой.
const POLYA = ['imya', 'kontakt', 'zadacha', 'srok_sdachi_faylov', 'zhelaemyy_srok', 'fayl'];

const oshibki = [];

// Закомментированный код, скрипты и стили на странице не считаются.
function ubratLishnee(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
}

// Разбирает теги: имя, атрибуты и место в тексте.
function nayitiTegi(html) {
  const tegi = [];
  for (const t of html.matchAll(/<([a-z][a-z0-9]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    const atributy = {};
    for (const a of t[2].matchAll(/([^\s=\/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) {
      atributy[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    }
    tegi.push({ imya: t[1].toLowerCase(), atributy, mesto: t.index });
  }
  return tegi;
}

// Ищет файл с точным совпадением больших и маленьких букв, даже на Windows.
function faylEst(put) {
  let tekushchaya = papka;
  for (const chast of put.split('/')) {
    if (!fs.existsSync(tekushchaya) || !fs.statSync(tekushchaya).isDirectory()) return false;
    if (!fs.readdirSync(tekushchaya).includes(chast)) return false;
    tekushchaya = path.join(tekushchaya, chast);
  }
  return fs.statSync(tekushchaya).isFile();
}

function proveritFormu(html, tegi) {
  const forma = tegi.find(t => t.imya === 'form');
  if (!forma) {
    oshibki.push('index.html: не найдена форма заявки');
    return;
  }

  for (const [metka, nuzhno] of Object.entries(METKI_FORMY)) {
    const est = forma.atributy[metka];
    if (est === undefined) {
      oshibki.push(`index.html: в форме пропала метка ${metka}`);
    } else if (est !== nuzhno) {
      oshibki.push(`index.html: у метки ${metka} значение «${est}», а нужно «${nuzhno}»`);
    }
  }

  const konets = html.toLowerCase().indexOf('</form', forma.mesto);
  const polyaFormy = tegi.filter(t =>
    ['input', 'textarea', 'select'].includes(t.imya) &&
    t.mesto > forma.mesto && (konets === -1 || t.mesto < konets));
  const nayitiPole = imya => polyaFormy.find(t => t.atributy.name === imya);

  const formName = nayitiPole('form-name');
  if (!formName) {
    oshibki.push('index.html: в форме пропало скрытое поле form-name');
  } else if (formName.atributy.value !== 'zayavka') {
    oshibki.push('index.html: у скрытого поля form-name должно быть значение «zayavka»');
  }
  if (!nayitiPole('bot-field')) {
    oshibki.push('index.html: в форме пропало поле bot-field (защита от спама)');
  }
  for (const pole of POLYA) {
    if (!nayitiPole(pole)) oshibki.push(`index.html: в форме пропало поле ${pole}`);
  }
}

// Проверяет ссылки, фото и адрес формы. Внешние адреса, телефон и почту пропускает.
function proveritSsylki(stranitsa, tegi, idStranits) {
  let skolko = 0;
  for (const teg of tegi) {
    for (const atribut of ['href', 'src', 'action']) {
      const adres = teg.atributy[atribut];
      if (adres === undefined || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(adres)) continue;
      skolko++;

      const [doRazdela, razdel] = adres.split('#');
      const bezVoprosa = doRazdela.split('?')[0];
      let fayl = stranitsa;
      if (bezVoprosa) fayl = bezVoprosa.replace(/^\//, '') || 'index.html';

      if (!faylEst(fayl)) {
        const chto = teg.imya === 'img' ? 'не найден файл фото' : 'ссылка на файл, которого нет:';
        oshibki.push(`${stranitsa}: ${chto} ${adres} (проверь имя, большие и маленькие буквы)`);
      } else if (razdel && idStranits[fayl] && !idStranits[fayl].has(razdel)) {
        oshibki.push(`${stranitsa}: ссылка #${razdel} ведёт в раздел, которого нет`);
      }
    }
  }
  return skolko;
}

const tegiStranits = {};
const idStranits = {};
for (const stranitsa of STRANITSY) {
  if (!faylEst(stranitsa)) {
    oshibki.push(`не найдена страница ${stranitsa}`);
    continue;
  }
  const html = ubratLishnee(fs.readFileSync(path.join(papka, stranitsa), 'utf8'));
  const tegi = nayitiTegi(html);
  tegiStranits[stranitsa] = tegi;
  idStranits[stranitsa] = new Set(tegi.map(t => t.atributy.id).filter(Boolean));
  if (stranitsa === 'index.html') proveritFormu(html, tegi);
}

let ssylok = 0;
for (const [stranitsa, tegi] of Object.entries(tegiStranits)) {
  ssylok += proveritSsylki(stranitsa, tegi, idStranits);
}

if (oshibki.length > 0) {
  console.error(`ПРОВЕРКА НЕ ПРОЙДЕНА. Найдено ошибок: ${oshibki.length}`);
  for (const oshibka of oshibki) console.error(`- ${oshibka}`);
  process.exitCode = 1; // по этому признаку GitHub ставит красную отметку
} else {
  const metok = Object.keys(METKI_FORMY).length + 2; // ещё form-name и bot-field
  console.log('ПРОВЕРКА ПРОЙДЕНА.');
  console.log(`- Форма: на месте ${metok} меток и ${POLYA.length} полей`);
  console.log(`- Внутренние ссылки и фото: проверено ${ssylok}`);
}

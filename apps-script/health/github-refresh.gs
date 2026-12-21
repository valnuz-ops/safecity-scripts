/**
 * Оновлення індексу пошуку й наявності на GitHub (search/index.json + search/stock.json) двічі на день.
 *
 * Чому: розклад (cron) GitHub Actions на безкоштовному тарифі ненадійний — запуски відкладаються
 * на години або випадають зовсім (03.12.2026: search-stock із 17 запусків на день фактично 1–2).
 * Ручний запуск (workflow_dispatch) GitHub виконує одразу — тож його смикає цей тригер Google.
 * Воркфлоу search-index збирає і індекс, і наявність (build_search_index.py + build_stock.py).
 *
 * Налаштування (один раз):
 * 1. Project Settings → Script properties → додати GH_TOKEN = fine-grained токен GitHub
 *    (лише репозиторій valnuz-ops/safecity-scripts, право Actions: Read and write).
 * 2. Виберіть функцію setupGithubRefreshTriggers → «Виконати» — щодня о 07:00 і 13:30 за Києвом.
 *    Повторний запуск не створює дублів.
 * 3. Перевірка: testGithubRefresh — у GitHub → Actions з'явиться запуск search-index (workflow_dispatch).
 * Якщо GitHub відповість помилкою — повідомлення в Telegram (той самий бот, що для помилок сайту).
 */
var GH_REPO = 'valnuz-ops/safecity-scripts';
var GH_WORKFLOW = 'search-index.yml';
var GH_HOURS = [[7, 0], [13, 30]];   // за Києвом: зранку — після нічних змін, удень — після новинок постачальника (~12:00)

function setupGithubRefreshTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'githubRefresh') ScriptApp.deleteTrigger(t);
  });
  GH_HOURS.forEach(function (h) {
    ScriptApp.newTrigger('githubRefresh').timeBased().everyDays(1).atHour(h[0]).nearMinute(h[1])
      .inTimezone('Europe/Kyiv').create();
  });
}

function testGithubRefresh() { githubRefresh(); }

function githubRefresh() {
  var token = PropertiesService.getScriptProperties().getProperty('GH_TOKEN');
  if (!token) { send_('⚠️ GitHub: немає GH_TOKEN у властивостях скрипта — індекс пошуку не оновлено'); return; }
  var url = 'https://api.github.com/repos/' + GH_REPO + '/actions/workflows/' + GH_WORKFLOW + '/dispatches';
  var opts = {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({ ref: 'main' })
  };
  var code = 0, body = '';
  for (var i = 0; i < 3; i++) {
    // «Адрес недоступен» — виняток, muteHttpExceptions його не ловить (16 і 21.12.2026 запуск упав без повтору)
    try { var r = UrlFetchApp.fetch(url, opts); code = r.getResponseCode(); body = r.getContentText(); }
    catch (e) { code = 'мережа'; body = String(e); }
    if (code === 204) return;
    if (code === 401 || code === 403 || code === 404) {
      send_('⚠️ GitHub: запуск ' + GH_WORKFLOW + ' відхилено (' + code + ') — перевірте токен GH_TOKEN (термін дії, права Actions).\n' + clip_(body, 300));
      return;
    }
    if (i < 2) Utilities.sleep(20000);
  }
  send_('⚠️ GitHub: не вдалося запустити ' + GH_WORKFLOW + ' (' + code + ')\n' + clip_(body, 300));
}

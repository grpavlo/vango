# Verification report

Повторна перевірка 23.11.2026 після прямого дозволу користувача виправити регресію. Обсяг цього gate — знайдений дефект початкової відстані в редагуванні; повне візуальне приймання блоку A залишається окремою перевіркою.

| Gate | Status | Evidence |
| --- | --- | --- |
| Plan success criteria checked | true | Збережена відстань доступна до OSRM, після помилки та при retry лише для початкових координат; зміна адрес прибирає її |
| Scope-targeted tests/checks run | true | 14/14 Node-тестів, Babel parse двох змінених mobile-файлів, node --check контролера, git diff --check |
| Static review completed or opted out | true | Переглянуто hook, підключення savedRoute в EditOrderScreen і регресійний тест; savedRoute не додається до залежностей ефекту й не спричиняє повторних запитів при кожному render |
| Failures and risks disclosed | true | Чинні 16 TypeScript-діагностик із попереднього порівняння baseline не виправлялися; TSX у цьому follow-up не змінювалися; пристрій/БД/push не перевірялися |
| No unreviewed blockers remain | true | Блокер початкової відстані усунуто; нових знахідок у цьому follow-up немає |

## Checks

- `node --test webUserPortal/tests/test-findings.test.mjs webUserPortal/tests/order-schedule.test.mjs webUserPortal/tests/portal-path.test.mjs`: 14/14 пройдено.
- Новий тест: збережені 100 км у межах одного міста залишаються доступними під час завантаження, після відмови сервісу та retry; успішні 110 км замінюють їх. Для нових координат відстань null навіть після помилки; повернення на початкові координати відновлює доступ до збереженого розрахунку. Рядкові й числові координати зіставляються однаково.
- Babel parse: `mobile-app/src/useRouteDistance.js`, `mobile-app/src/screens/EditOrderScreen.js` — пройдено.
- `node --check src/controllers/orderController.js`, `git diff --check` — пройдено.

## Findings

Регресія з попереднього звіту виправлена: `useRouteDistance` приймає необов’язковий savedRoute, звіряє всі чотири координати та перевіряє збережену відстань на finite/non-negative. Новий розрахунок має пріоритет. CreateOrderScreen не передає savedRoute, його поведінка не змінена цим виправленням. Перевірка hook виконана ізольованим harness, а не на пристрої; реальний PUT замовлення не виконувався.

## Result

Gate виправлення регресії пройдено. Ready for implementation agenda. Попередній блокер нижче є історичним і більше не актуальний. Невиконані візуальні перевірки та частини B залишаються відкритими.

# Implementation agenda

- **Зроблено:** початковий розрахунок маршруту прив’язано до його координат; очікування/помилка OSRM більше не прибирають збережені 100 км і ознаку примусового далекого замовлення для незміненого маршруту.
- **Змінені файли цього follow-up:** `mobile-app/src/useRouteDistance.js`, `mobile-app/src/screens/EditOrderScreen.js`, `webUserPortal/tests/test-findings.test.mjs`, цей звіт.
- **Перевірка:** 14 тестів, синтаксис, статичний review та перевірка diff пройдені.
- **Далі:** ручне візуальне приймання A, ізольовані runtime-сценарії та продуктові рішення з [[2026-11-23 - test-findings-investigation]]. Пункти 1, 12, 15 не закрито цілком. Commit/push/deploy не виконано.

---

## Історичний звіт до виправлення

# Verification report

Дата: 23.11.2026. План: [[plans/2026-11-23 - test-findings-fixes]]. Дослідження: [[2026-11-23 - test-findings-investigation]].

| Gate | Status | Evidence |
| --- | --- | --- |
| Plan success criteria checked | false | Реалізацію A звірено; немає візуального підтвердження п.19, є ризик у редагуванні |
| Scope-targeted tests/checks run | true | 13/13 Node-тестів, Babel parse 6 mobile-файлів, node --check контролера, diff --check |
| Static review completed or opted out | true | Переглянуто всі diff та новий hook/component/test; звірено apiFetch і серверний responseResult |
| Failures and risks disclosed | true | Знахідки й обмеження нижче |
| No unreviewed blockers remain | false | Потрібне виправлення знайденої регресії та повторна перевірка |

## Checks

- `node --test webUserPortal/tests/test-findings.test.mjs webUserPortal/tests/order-schedule.test.mjs webUserPortal/tests/portal-path.test.mjs`: 13/13 пройдено. Нові тести: статуси, відмінювання, джерело надісланої ціни, негативні відповіді OSRM, приховування попередньої відстані й гонка повторних запитів.
- `node --check src/controllers/orderController.js`: пройдено.
- Babel parser: CreateOrderScreen, EditOrderScreen, MyOrdersScreen, OrderDetailScreen, useRouteDistance, RouteDistanceNotice — пройдено. Перший запуск із неправильного cwd не знайшов parser; повтор із кореня успішний.
- `git diff --check`: пройдено.
- `webUserPortal: tsc --noEmit --pretty false`: не пройдено, 16 діагностик. Порівняння TypeScript compiler API з версіями двох змінених TSX із HEAD: baseline 16, current 16, доданих/прибраних діагностик немає. Наявні TS2741/TS2367 у customer-portal, ImportMeta.env у google-maps, рекурсивні типи portal-dashboard, типи Cloudflare. Не виправлено.

## Findings

1. **Блокер, потенційна регресія п.1.** `mobile-app/src/screens/EditOrderScreen.js:182`: замість початкової `order.distance` hook починає з null. Для далекого маршруту понад 70 км у межах однакового міста це тимчасово прибирає isForcedLongDistance; isIntraCityOrder стає true. `save`, рядок 225, формує orderType із цього значення. Якщо зберегти до успіху OSRM або після його помилки, клієнт може надіслати LOCAL для раніше LONG_DISTANCE. Серверне завершення сценарію не відтворено. Потрібно зберегти прив’язаний до незмінених координат початковий розрахунок або іншим способом не міняти чинну класифікацію через очікування/помилку; нові адреси не повинні отримати стару відстань. Реалізацію після gate не змінено.
2. Немає runtime/візуальної перевірки safe area, великого шрифту, реального діалогу введення 2350, видалення й доставки push. Для п.5 min/step тепер 1 грн у двох діалогах; це відповідає чинному Math.round у payload клієнтів і мобільному введенні. Обробники зберігають finite/positive валідацію. П.20 успіх показується після await apiFetch, який кидає помилку для неуспішного HTTP; помилка не викликає навігацію/оновлення списку. Це статична перевірка.

## Стан пунктів

На рівні внесених змін реалізовано 5, 7, 11, 16, 20; п.19 реалізовано, візуальне приймання відкрите. Пункти 1 (маршрут), 12 (відмінювання) та 15 (показ збереженої пропозиції) реалізовано лише в межах A; частини B не закриті. П.1 має зазначений блокер. Повністю прийняти весь A не можна до усунення знахідки й потрібних перевірок.

## Result

**Blocked until follow-up.** Implementation agenda не публікується. За `.cursor/skills/verify-implementation/SKILL.md`: «Do not auto-fix failures unless the user asks after seeing the reports.» Знахідки не виправлялися після gate. Commit, push і deploy не виконувалися. Сторонні зміни api.js, початкові документи та uploads збережені.

---
date: 2026-11-23
status: blocked
type: verification
---

## Verification report

Обсяг: прямий запит користувачки реалізувати п.17 та мобільну частину п.18 [[../ЛИСТ_РОЗРОБНИКУ]]. Цей запит розширює попередній [[plans/2026-11-23 - test-findings-fixes|план]] для цих двох пунктів. Попередні звіти не перезаписано.

| Gate | Status | Evidence |
| --- | --- | --- |
| Plan success criteria checked | false | Обидві функції додано; ізольовані тести пройдено, реального push/пристрою/HTTP-БД приймання немає; загальний diff check заблокований |
| Scope-targeted tests/checks run | true | 33/33; нові 6/6 повторно з TZ=Europe/Kyiv; node --check; JSX parse; diff check |
| Static review completed or opted out | true | Переглянуто updateStatus, маршрут, Order.update, модель Order, push.js, мобільні notification targets, create/edit scheduling та серверний updateOrder |
| Failures and risks disclosed | true | Відомий CRLF-блокер, межі mock-тестів і доставки описано нижче |
| No unreviewed blockers remain | false | Раніше зафіксовані дев’ять CRLF-рядків усе ще блокують загальний git diff --check |

### Внесені зміни

- `src/controllers/orderController.js`: після підтвердження замовником DELIVERED → COMPLETED призначеному водію надсилається «Замовник підтвердив доставку», «Замовлення №… виконано», з orderId та переходом до деталей. Чинний sendUserNotification записує подію в центр сповіщень і перевіряє consent/token перед push. Адміністративне завершення й переміщення простроченого IN_PROGRESS в історію не називаються підтвердженням доставки замовником.
- Завершення використовує атомарний UPDATE з перевіркою попереднього статусу. Конкурентний запит із застарілим статусом повертає 409 до розрахунку балансу та сповіщення; повторне підтвердження замовником відхиляється чинною валідацією. Перевірки прав збережено. Інші переходи продовжують використовувати order.save.
- `mobile-app/src/screens/EditOrderScreen.js`: режими «Якнайшвидше / До 1 год / Запланувати» для місцевого маршруту; ініціалізація з timingOption; приховування детальних дат та freeDate у швидких режимах; PATCH із timingOption і відповідними часовими вікнами. Швидкі вікна відповідають чинній формі створення.
- Збереження вільної дати не перезапускає чинний семиденний інтервал. Дати кінців вікон доступні окремо; зміна початкової дати зберігає календарний зсув кінця через північ. Додано перевірку послідовності вікон і повідомлення про помилку збереження.
- `webUserPortal/tests/completion-mobile-edit.test.mjs`: шість нових регресійних тестів фактичного контролера та JSX-форми з mock-залежностями.

### Checks

- `node --test tests/push-notifications.test.js webUserPortal/tests/completion-mobile-edit.test.mjs webUserPortal/tests/test-findings-follow-up.test.mjs webUserPortal/tests/test-findings.test.mjs webUserPortal/tests/order-schedule.test.mjs webUserPortal/tests/portal-path.test.mjs`: **33/33**.
- `TZ=Europe/Kyiv node --test webUserPortal/tests/completion-mobile-edit.test.mjs`: **6/6**.
- `node --check src/controllers/orderController.js`: пройдено.
- TypeScript createSourceFile, ScriptKind.JSX для EditOrderScreen: **0 parseDiagnostics**.
- `git diff --check -- mobile-app/src/screens/EditOrderScreen.js`: пройдено.
- Загальний `git diff --check`: не пройдено. Ті самі дев’ять рядків, які існували до цього запиту: OrderDetailScreen.js 74/416/1035/1096/1576/1643/1912; orderController.js тепер 3344/3369 (зміст старих рядків незмінний, змінилися номери).

### Findings та межі

1. Нових функціональних невдач у виконаних перевірках немає. Початкові тестові невдачі були спричинені downlevel-транспіляцією harness, яка змінювала блокову область видимості; harness виконує код із target ES2022.
2. Тести не запускають Express/Sequelize/реальний React Native. Атомарність спирається на SQL UPDATE з умовою статусу; гонку змодельовано. Потрібне приймання на ізольованій БД з двома акаунтами, Android/iOS, великим шрифтом, DST та реальною доставкою push/переходом із нього.
3. Сповіщення використовує чинний best-effort механізм без transactional outbox. Захист від повторних/конкурентних підтверджень не є гарантією доставки при падінні процесу між збереженням статусу та сповіщенням або відмові БД/Expo. Чинний розрахунок балансу та запис статусу залишаються окремими операціями; фінансову архітектуру цей прохід не змінює.
4. Попередній CRLF-блокер не виправлявся. Згідно з `.cursor/skills/verify-implementation/SKILL.md`: «Do not auto-fix failures unless the user asks after seeing the reports.» У цьому запиті реалізовано два названі функціональні пункти. Старі незакомічені зміни збережено.

### Result

**Blocked until follow-up** для загального verification gate. Implementation agenda не публікується. Функції додані локально, але приймання на пристрої та доставка push не підтверджені. Commit/push/deploy не виконано.

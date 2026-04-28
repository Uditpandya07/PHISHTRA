# S8-T2: Risk Decision Handoff from Background Service

## Todo List

- [x] Analyze requirements and existing codebase
- [ ] Add `matchedSignals` and `explanation` to `PendingNavigation` in `shared/navigation-storage.ts`
- [ ] Add `matchedSignals` and `explanation` to `WarningPageQueryResponse` in `shared/messages.ts`
- [ ] Update `_buildPendingNavigation()` in `background/navigation-interceptor.ts` to include matched signals and explanation
- [ ] Update `WARNING_PAGE_QUERY` handler in `background/index.ts` to forward new fields
- [ ] Update `warning/index.ts` to render matched signals and explanation string
- [ ] Update/verify tests in `__tests__/warning-page.test.ts`
- [ ] Run tests to verify implementation

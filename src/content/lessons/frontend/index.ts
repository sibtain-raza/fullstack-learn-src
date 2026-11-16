import type { LessonSource } from '../../types';
import { browserMentalModel } from './start/browser-mental-model';
import { frontendTooling } from './start/frontend-tooling';
import { workingWithAiTools } from './start/working-with-ai-tools';
import { closures } from './js/closures';
import { llmForFrontend } from './ai/llm-for-frontend';
import { aiCodingWorkflow } from './ai/ai-coding-workflow';
import { streamingChatUi } from './ai/streaming-chat-ui';
import { safeAiOutput } from './ai/safe-ai-output';
import { evalsAndGuardrails } from './ai/evals-and-guardrails';
import { toolsRagAgents } from './ai/tools-rag-agents';
import { aiUxPatterns } from './ai/ai-ux-patterns';
import { microFrontendsInterview } from './senior/micro-frontends-interview';
import { componentApiDesign } from './senior/component-api-design';
import { i18nFlagsExperiments } from './senior/i18n-flags-experiments';
import { buildSystemsMonorepos } from './senior/build-systems-monorepos';
import { scenarioQuestions } from './senior/scenario-questions';
import { seniorBehavioural } from './senior/senior-behavioural';
import { patternsInterview } from './senior/patterns-interview';
import { rapidFireDeck } from './practice/rapid-fire-deck';
import { behaviouralBank } from './practice/behavioural-bank';
import { dsaArraysBank } from './practice/dsa-arrays-bank';
import { dsaStructuresBank } from './practice/dsa-structures-bank';
import { machineCodingBank } from './practice/machine-coding-bank';
import { asyncDomBank } from './practice/async-dom-bank';
import { jsUtilitiesBank } from './practice/js-utilities-bank';
import { hooksStatePatterns } from './patterns/hooks-state-patterns';
import { choosingPatterns } from './patterns/choosing-patterns';
import { loadingPatterns } from './patterns/loading-patterns';
import { renderingArchitectures } from './patterns/rendering-architectures';
import { jsDesignPatterns } from './patterns/js-design-patterns';
import { reactComponentPatterns } from './patterns/react-component-patterns';
import { jsFunctionDrills } from './interview/js-function-drills';
import { uiCodingRounds } from './interview/ui-coding-rounds';
import { portfolioCapstones } from './interview/portfolio-capstones';
import { interviewStrategy } from './interview/interview-strategy';
import { designArchitectureDecisions } from './design/architecture-decisions';
import { designComponentLibrary } from './design/component-library';
import { designCollabEditor } from './design/collab-editor';
import { designChat } from './design/chat';
import { designAutocomplete } from './design/autocomplete';
import { designNewsFeed } from './design/news-feed';
import { radioMethod } from './design/radio-method';
import { releaseEngineering } from './prod/release';
import { pwaOffline } from './prod/pwa-offline';
import { frontendObservability } from './prod/observability';
import { supplyChain } from './prod/supply-chain';
import { authFrontend } from './prod/auth-frontend';
import { csrfCors } from './prod/csrf-cors';
import { xssCsp } from './prod/xss-csp';
import { testCiQuality } from './test/ci-quality';
import { testE2ePlaywright } from './test/e2e-playwright';
import { testNetworkMsw } from './test/network-msw';
import { testComponents } from './test/components';
import { testStrategy } from './test/strategy';
import { budgetsMonitoring } from './perf/budgets-monitoring';
import { memoryLeaks } from './perf/memory';
import { renderingPerf } from './perf/rendering';
import { javascriptCost } from './perf/javascript-cost';
import { loadingPerf } from './perf/loading';
import { webVitals } from './perf/web-vitals';
import { realtime } from './data/realtime';
import { apiClients } from './data/api-clients';
import { stateMachines } from './data/state-machines';
import { serverState } from './data/server-state';
import { nextAssetsSeo } from './next/assets-seo';
import { nextAuthDeploy } from './next/auth-deploy';
import { nextMutations } from './next/mutations';
import { nextDataCaching } from './next/data-caching';
import { nextServerClient } from './next/server-client';
import { nextAppRouter } from './next/app-router';
import { nextRenderingModel } from './next/rendering-model';
import { concurrent } from './react/concurrent';
import { reactPerformance } from './react/performance';
import { contextComposition } from './react/context-composition';
import { formsLists } from './react/forms-lists';
import { customHooks } from './react/custom-hooks';
import { effects } from './react/effects';
import { stateDesign } from './react/state-design';
import { renderModel } from './react/render-model';
import { a11yReview } from './css/a11y-review';
import { tailwindArchitecture } from './css/tailwind-architecture';
import { ariaComponents } from './css/aria-components';
import { a11yFoundations } from './css/a11y-foundations';
import { modernTokens } from './css/modern-tokens';
import { gridResponsive } from './css/grid-responsive';
import { flexbox } from './css/flexbox';
import { cascadeBoxModel } from './css/cascade-box-model';
import { semanticHtml } from './css/semantic-html';
import { positioningStacking } from './css/positioning-stacking';
import { animationMotion } from './css/animation-motion';
import { browserApis } from './js/browser-apis';
import { configTooling } from './ts/config-tooling';
import { reactBoundaries } from './ts/react-boundaries';
import { advancedTypes } from './ts/advanced-types';
import { generics } from './ts/generics';
import { narrowing } from './ts/narrowing';
import { typesInference } from './ts/types-inference';
import { fetchStorage } from './js/fetch-storage';
import { domEvents } from './js/dom-events';
import { errorsModules } from './js/errors-modules';
import { promisesAsync } from './js/promises-async';
import { eventLoop } from './js/event-loop';
import { functionsHigherOrder } from './js/functions-higher-order';
import { arraysIterators } from './js/arrays-iterators';
import { typesCoercion } from './js/types-coercion';
import { classes } from './js/classes';
import { thisPrototypes } from './js/this-prototypes';
import { executionScopeHoisting } from './js/execution-scope-hoisting';

/** Frontend lessons by track id, in study order. */
export const frontendLessons: Record<string, LessonSource[]> = {
  'fe-start': [browserMentalModel, frontendTooling, workingWithAiTools],
  'fe-js': [executionScopeHoisting, closures, thisPrototypes, classes, typesCoercion, arraysIterators, functionsHigherOrder, eventLoop, promisesAsync, errorsModules, domEvents, fetchStorage, browserApis],
  'fe-ts': [typesInference, narrowing, generics, advancedTypes, reactBoundaries, configTooling],
  'fe-css': [semanticHtml, cascadeBoxModel, positioningStacking, flexbox, gridResponsive, modernTokens, animationMotion, a11yFoundations, ariaComponents, tailwindArchitecture, a11yReview],
  'fe-react': [renderModel, stateDesign, effects, customHooks, formsLists, contextComposition, reactPerformance, concurrent],
  'fe-next': [nextRenderingModel, nextAppRouter, nextServerClient, nextDataCaching, nextMutations, nextAuthDeploy, nextAssetsSeo],
  'fe-data': [serverState, stateMachines, apiClients, realtime],
  'fe-perf': [webVitals, loadingPerf, javascriptCost, renderingPerf, memoryLeaks, budgetsMonitoring],
  'fe-test': [testStrategy, testComponents, testNetworkMsw, testE2ePlaywright, testCiQuality],
  'fe-prod': [xssCsp, csrfCors, authFrontend, supplyChain, frontendObservability, pwaOffline, releaseEngineering],
  'fe-design': [radioMethod, designNewsFeed, designAutocomplete, designChat, designCollabEditor, designComponentLibrary, designArchitectureDecisions],
  'fe-patterns': [jsDesignPatterns, reactComponentPatterns, hooksStatePatterns, loadingPatterns, renderingArchitectures, choosingPatterns],
  'fe-ai': [llmForFrontend, aiCodingWorkflow, streamingChatUi, safeAiOutput, evalsAndGuardrails, toolsRagAgents, aiUxPatterns],
  'fe-practice': [jsUtilitiesBank, asyncDomBank, machineCodingBank, dsaArraysBank, dsaStructuresBank, rapidFireDeck, behaviouralBank],
  'fe-senior': [patternsInterview, microFrontendsInterview, componentApiDesign, i18nFlagsExperiments, buildSystemsMonorepos, scenarioQuestions, seniorBehavioural],
  'fe-interview': [jsFunctionDrills, uiCodingRounds, portfolioCapstones, interviewStrategy],
};

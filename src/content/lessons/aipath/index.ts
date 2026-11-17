import type { LessonSource } from '../../types';
import { pythonForEngineers } from './python-for-engineers';
import { numpyPandas } from './numpy-pandas';
import { calculusForLearning } from './calculus-for-learning';
import { linearRegression } from './linear-regression';
import { probabilityLogistic } from './probability-logistic';
import { generalisationMetrics } from './generalisation-metrics';
import { treesClusteringPca } from './trees-clustering-pca';
import { mlProduction } from './ml-production';
import { backprop } from './backprop';
import { pytorchFundamentals } from './pytorch-fundamentals';
import { trainingWorks } from './training-works';
import { tokenisation } from './tokenisation';
import { attentionTransformer } from './attention-transformer';
import { smallGpt } from './small-gpt';
import { modernArchitecture } from './modern-architecture';
import { hfEcosystem } from './hf-ecosystem';
import { sftLora } from './sft-lora';
import { preferenceTuning } from './preference-tuning';
import { rlReasoning } from './rl-reasoning';
import { scalingDistributed } from './scaling-distributed';
import { modelApis } from './model-apis';
import { contextEngineering } from './context-engineering';
import { embeddingsRag } from './embeddings-rag';
import { betterRetrieval } from './better-retrieval';

/** AI path lessons by track id, in study order. Lessons are added track by track. */
export const aiPathLessons: Record<string, LessonSource[]> = {
  'aip-python': [pythonForEngineers, numpyPandas, calculusForLearning],
  'aip-ml': [linearRegression, probabilityLogistic, generalisationMetrics, treesClusteringPca, mlProduction],
  'aip-dl': [backprop, pytorchFundamentals, trainingWorks, tokenisation, attentionTransformer, smallGpt, modernArchitecture],
  'aip-adapt': [hfEcosystem, sftLora, preferenceTuning, rlReasoning, scalingDistributed],
  'aip-apps': [modelApis, contextEngineering, embeddingsRag, betterRetrieval],
  'aip-eval': [],
  'aip-serve': [],
  'aip-career': [],
};

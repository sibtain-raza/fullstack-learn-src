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

/** AI path lessons by track id, in study order. Lessons are added track by track. */
export const aiPathLessons: Record<string, LessonSource[]> = {
  'aip-python': [pythonForEngineers, numpyPandas, calculusForLearning],
  'aip-ml': [linearRegression, probabilityLogistic, generalisationMetrics, treesClusteringPca, mlProduction],
  'aip-dl': [backprop, pytorchFundamentals, trainingWorks, tokenisation, attentionTransformer, smallGpt, modernArchitecture],
  'aip-adapt': [],
  'aip-apps': [],
  'aip-eval': [],
  'aip-serve': [],
  'aip-career': [],
};

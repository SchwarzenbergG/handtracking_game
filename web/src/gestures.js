import { featureMap, featureVector } from "./features.js";
import { sequenceVector } from "./sequence.js";

// Tuned to fixtures/samples.json: web_pose passes, open_palm and fist do not.
// A straight finger has curl near π and extension well above 1.
export const RULE = {
  indexExt: 1.6,
  pinkyExt: 1.5,
  middleExt: 1.25,
  ringExt: 1.25,
  indexCurl: 2.4,
  pinkyCurl: 2.2,
  middleCurl: 1.8,
  ringCurl: 1.8,
};

export function decideRule(sample) {
  const features = featureMap(sample);
  const web =
    features.index_ext >= RULE.indexExt &&
    features.pinky_ext >= RULE.pinkyExt &&
    features.middle_ext <= RULE.middleExt &&
    features.ring_ext <= RULE.ringExt &&
    features.index_curl >= RULE.indexCurl &&
    features.pinky_curl >= RULE.pinkyCurl &&
    features.middle_curl <= RULE.middleCurl &&
    features.ring_curl <= RULE.ringCurl;
  return { name: web ? "web" : "none", score: web ? 1 : 0, decider: "rule" };
}

function softmax(scores) {
  const peak = Math.max(...scores);
  const exps = scores.map((score) => Math.exp(score - peak));
  const sum = exps.reduce((total, value) => total + value, 0);
  return exps.map((value) => value / sum);
}

function classify(values, model, decider) {
  const scaled = values.map((value, index) => {
    const spread = model.scale[index] || 1;
    return (value - model.mean[index]) / spread;
  });
  const scores = model.labels.map((_, classIndex) => {
    let score = model.intercept[classIndex];
    const weights = model.coefficients[classIndex];
    for (let index = 0; index < scaled.length; index += 1) {
      score += scaled[index] * weights[index];
    }
    return score;
  });
  const probabilities = softmax(scores);
  let best = 0;
  for (let index = 1; index < probabilities.length; index += 1) {
    if (probabilities[index] > probabilities[best]) best = index;
  }
  return {
    name: model.labels[best],
    score: probabilities[best],
    decider,
  };
}

export function decideLinear(sample, model) {
  return classify(featureVector(sample), model, "classifier");
}

// A flick is several samples. Fewer than four frames has no path yet.
export function decideSequence(frames, model) {
  if (!model || model.kind !== "sequence" || !frames || frames.length < 4) {
    return { name: "none", score: 0, decider: "movement" };
  }
  return classify(sequenceVector(frames), model, "movement");
}

export function decide(sample, model) {
  if (model && model.kind === "sequence") {
    return { name: "none", score: 0, decider: "movement" };
  }
  if (model) return decideLinear(sample, model);
  return decideRule(sample);
}

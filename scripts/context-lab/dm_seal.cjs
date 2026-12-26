'use strict';
// OB-AI-027. Inputs sealed before the first evaluation. Synthetic label source only.
const datasets = {
  "target": "55962ed3796e50191a1350c4b891f38bae4f7bf6609a0a57cd3a2e9bd3072866",
  "stance": "1036ff63b12fdc7cc422dac36cd5fc98b0287757a0ab1d8dc6c00ee23cdc10b0",
  "short": "53071dd2dc56e83656119ee42f50aaaa1d67ef1282b6bc52be8c9a30c7e4232a"
};
const deck = 'af4f57d27aa95c54b26fe88d1eb7a6235c21937f139ea8efcd882d43b3903fc0';
// Scores recorded only after the methods and inputs were locked.
const recordings = {
  "qwen": "dee9234b3fa6c76f4a25e3beb0154a586f7ccd79d8e04cea56e8c5a2e1d6cac7",
  "nli": "ab56314aa9d03e84b5dded1f2aecf0ebd4f3898183fe312c1e8695071730e154",
  "plain": "e2826d27a1f8383a7f72a8144361b2c47e4056098032fefb62339dc0f6460ae6",
  "paired": "2997c1f092b6059296ed79c37f7a1bd0a68ee4c8f8d853959e60bedfbb4c625e"
};
module.exports = {datasets, deck, recordings};

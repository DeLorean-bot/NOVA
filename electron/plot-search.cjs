const { plotWords, findPlotMovies } = require('./plot-lookup.cjs');
const { correctPlotSpelling } = require('./plot-spelling.cjs');

module.exports = {
  plotWords,
  findPlotMovies: (query, json, findMovie, report) =>
    findPlotMovies(query, json, findMovie, report, correctPlotSpelling),
};

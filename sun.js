/* 日出日落：按经纬度在本地计算，不联网（标准太阳位置公式，误差约 1 分钟）。 */
(function (root) {
  'use strict';
  var rad = Math.PI / 180;
  var DAY = 86400000, J1970 = 2440588, J2000 = 2451545, J0 = 0.0009;
  var OBLIQ = rad * 23.4397;

  function toDays(ms) { return ms / DAY - 0.5 + J1970 - J2000; }
  function fromJulian(j) { return new Date((j + 0.5 - J1970) * DAY); }
  function meanAnomaly(d) { return rad * (357.5291 + 0.98560028 * d); }
  function eclipticLongitude(M) {
    var C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    return M + C + rad * 102.9372 + Math.PI;
  }
  function transit(ds, M, L) { return J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L); }

  // date：当天任意时刻（取当天本地中午计算）。返回 { rise, set }（Date），极昼/极夜时返回 { polar: 'day'|'night' }
  function times(date, lat, lon) {
    var noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime();
    var lw = -lon * rad, phi = lat * rad;
    var n = Math.round(toDays(noon) - J0 - lw / (2 * Math.PI));
    var ds = J0 + lw / (2 * Math.PI) + n;
    var M = meanAnomaly(ds), L = eclipticLongitude(M);
    var dec = Math.asin(Math.sin(OBLIQ) * Math.sin(L));
    var jNoon = transit(ds, M, L);
    var cosW = (Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (cosW < -1) return { polar: 'day' };
    if (cosW > 1) return { polar: 'night' };
    var w = Math.acos(cosW);
    var jSet = transit(J0 + (w + lw) / (2 * Math.PI) + n, M, L);
    return { rise: fromJulian(jNoon - (jSet - jNoon)), set: fromJulian(jSet) };
  }

  var api = { times: times };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sun = api;
})(this);

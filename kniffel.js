// Kniffel-Rechenkern: Regeln nach der aktuellen Spielregel von Schmidt Spiele (Anleitung 51203).
// Klassisches Skript (kein ES-Modul), legt genau ein Objekt window.Kniffel an.
window.Kniffel = (function () {
  "use strict";

  // Die Feldnamen in fester Reihenfolge: oben (einser bis sechser), dann unten.
  var FELDER = [
    "einser", "zweier", "dreier", "vierer", "fuenfer", "sechser",
    "dreierpasch", "viererpasch", "fullhouse", "kleinestrasse",
    "grossestrasse", "kniffel", "chance"
  ];
  var OBEN = FELDER.slice(0, 6);            // einser bis sechser
  var UNTEN = FELDER.slice(6);              // dreierpasch bis chance

  // Neues, leeres Blatt: alle Felder null (leer), extraKniffel 0.
  function leeresBlatt() {
    var blatt = {};
    for (var i = 0; i < FELDER.length; i++) {
      blatt[FELDER[i]] = null;
    }
    blatt.extraKniffel = 0;
    return blatt;
  }

  // Alle erlaubten Werte eines Feldes, aufsteigend, immer mit 0 für Streichen.
  function erlaubteWerte(feld) {
    var werte = [];
    var i;
    var multiplikator = { einser: 1, zweier: 2, dreier: 3, vierer: 4, fuenfer: 5, sechser: 6 };
    if (multiplikator[feld] !== undefined) {
      // Oberer Bereich: 0 bis 5 mal Augenzahl.
      for (i = 0; i <= 5; i++) {
        werte.push(i * multiplikator[feld]);
      }
      return werte;
    }
    if (feld === "dreierpasch" || feld === "viererpasch" || feld === "chance") {
      werte.push(0);
      for (i = 5; i <= 30; i++) {
        werte.push(i);
      }
      return werte;
    }
    if (feld === "fullhouse") { return [0, 25]; }
    if (feld === "kleinestrasse") { return [0, 30]; }
    if (feld === "grossestrasse") { return [0, 40]; }
    if (feld === "kniffel") { return [0, 50]; }
    return []; // Unbekanntes Feld: nichts erlaubt.
  }

  // Wurf auswerten: Anzahl je Augenzahl, Summe, Häufigkeiten.
  function analyse(wuerfel) {
    var zaehler = {};   // Augenzahl -> Anzahl
    var summe = 0;
    var maxGleich = 0;
    var i, v;
    for (i = 0; i < wuerfel.length; i++) {
      v = wuerfel[i];
      zaehler[v] = (zaehler[v] || 0) + 1;
      summe += v;
      if (zaehler[v] > maxGleich) { maxGleich = zaehler[v]; }
    }
    var augenzahlen = [];
    for (v in zaehler) {
      if (Object.prototype.hasOwnProperty.call(zaehler, v)) { augenzahlen.push(Number(v)); }
    }
    augenzahlen.sort(function (a, b) { return a - b; });
    return {
      zaehler: zaehler,
      summe: summe,
      maxGleich: maxGleich,
      alleGleich: augenzahlen.length === 1
    };
  }

  // Sind alle genannten Augenzahlen (mindestens einmal) im Wurf vertreten?
  function enthaeltAlle(a, werte) {
    for (var i = 0; i < werte.length; i++) {
      if (!a.zaehler[werte[i]]) { return false; }
    }
    return true;
  }

  // Fullhouse: genau drei gleiche und zwei andere gleiche (Fünf gleiche zählen nicht).
  function istFullhouse(a) {
    if (a.alleGleich) { return false; }
    var v, drei = false, zwei = false;
    for (v in a.zaehler) {
      if (Object.prototype.hasOwnProperty.call(a.zaehler, v)) {
        if (a.zaehler[v] === 3) { drei = true; }
        if (a.zaehler[v] === 2) { zwei = true; }
      }
    }
    return drei && zwei;
  }

  // Punkte, die dieser Wurf in diesem Feld bringt; 0, wenn die Bedingung nicht erfüllt ist.
  function punkteFuerWurf(feld, wuerfel, blatt) {
    var a = analyse(wuerfel);
    // Joker: alle fünf gleich und im Feld kniffel steht schon 50.
    var joker = a.alleGleich && blatt && blatt.kniffel === 50;

    switch (feld) {
      case "einser":   return (a.zaehler[1] || 0) * 1;
      case "zweier":   return (a.zaehler[2] || 0) * 2;
      case "dreier":   return (a.zaehler[3] || 0) * 3;
      case "vierer":   return (a.zaehler[4] || 0) * 4;
      case "fuenfer":  return (a.zaehler[5] || 0) * 5;
      case "sechser":  return (a.zaehler[6] || 0) * 6;
      case "dreierpasch":  return a.maxGleich >= 3 ? a.summe : 0;
      case "viererpasch":  return a.maxGleich >= 4 ? a.summe : 0;
      case "fullhouse":    return (joker || istFullhouse(a)) ? 25 : 0;
      case "kleinestrasse":
        return (joker || enthaeltAlle(a, [1, 2, 3, 4]) || enthaeltAlle(a, [2, 3, 4, 5]) ||
                enthaeltAlle(a, [3, 4, 5, 6])) ? 30 : 0;
      case "grossestrasse":
        return (joker || enthaeltAlle(a, [1, 2, 3, 4, 5]) || enthaeltAlle(a, [2, 3, 4, 5, 6])) ? 40 : 0;
      case "kniffel": return a.alleGleich ? 50 : 0;
      case "chance":  return a.summe;
    }
    return 0; // Unbekanntes Feld.
  }

  // true, wenn alle fünf Würfel gleich sind und im Feld kniffel schon 50 steht.
  // Gibt immer true oder false zurück, auch ohne Blatt.
  function istWeitererKniffel(wuerfel, blatt) {
    return analyse(wuerfel).alleGleich && !!blatt && blatt.kniffel === 50;
  }

  // Summe der Felder einser bis sechser; leere Felder zählen 0.
  function summeOben(blatt) {
    var summe = 0;
    for (var i = 0; i < OBEN.length; i++) {
      var wert = blatt[OBEN[i]];
      if (wert !== null && wert !== undefined) { summe += wert; }
    }
    return summe;
  }

  // Bonus 35, wenn die obere Summe mindestens 63 ist, sonst 0.
  function bonus(blatt) {
    return summeOben(blatt) >= 63 ? 35 : 0;
  }

  // Obere Summe plus Bonus.
  function gesamtOben(blatt) {
    return summeOben(blatt) + bonus(blatt);
  }

  // Summe der Felder dreierpasch bis chance plus 50 je weiterer Kniffel.
  function summeUnten(blatt) {
    var summe = 0;
    for (var i = 0; i < UNTEN.length; i++) {
      var wert = blatt[UNTEN[i]];
      if (wert !== null && wert !== undefined) { summe += wert; }
    }
    summe += (blatt.extraKniffel || 0) * 50;
    return summe;
  }

  // Endsumme: oben plus unten.
  function endsumme(blatt) {
    return gesamtOben(blatt) + summeUnten(blatt);
  }

  // true, wenn kein Feld mehr leer (null) ist.
  function istVoll(blatt) {
    for (var i = 0; i < FELDER.length; i++) {
      if (blatt[FELDER[i]] === null || blatt[FELDER[i]] === undefined) { return false; }
    }
    return true;
  }

  // Rangliste: Liste von { name, blatt } -> Liste von { name, punkte, platz },
  // absteigend nach Endsumme; bei Gleichstand derselbe Platz (zum Beispiel 1, 1, 3).
  function rangfolge(spieler) {
    var liste = [];
    var i;
    for (i = 0; i < spieler.length; i++) {
      liste.push({ name: spieler[i].name, punkte: endsumme(spieler[i].blatt) });
    }
    liste.sort(function (a, b) { return b.punkte - a.punkte; });
    var ergebnis = [];
    for (i = 0; i < liste.length; i++) {
      var platz = (i > 0 && liste[i].punkte === liste[i - 1].punkte)
        ? ergebnis[i - 1].platz
        : i + 1;
      ergebnis.push({ name: liste[i].name, punkte: liste[i].punkte, platz: platz });
    }
    return ergebnis;
  }

  // true, wenn wert in erlaubteWerte(feld) steht.
  function istErlaubt(feld, wert) {
    var werte = erlaubteWerte(feld);
    for (var i = 0; i < werte.length; i++) {
      if (werte[i] === wert) { return true; }
    }
    return false;
  }

  return {
    FELDER: FELDER,
    leeresBlatt: leeresBlatt,
    erlaubteWerte: erlaubteWerte,
    punkteFuerWurf: punkteFuerWurf,
    istWeitererKniffel: istWeitererKniffel,
    summeOben: summeOben,
    bonus: bonus,
    gesamtOben: gesamtOben,
    summeUnten: summeUnten,
    endsumme: endsumme,
    istVoll: istVoll,
    rangfolge: rangfolge,
    istErlaubt: istErlaubt
  };
})();
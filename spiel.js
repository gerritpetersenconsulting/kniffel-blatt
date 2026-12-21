// Spiellogik ohne DOM: Spieler anlegen, Spieler am Zug, Rückgängig, Speichern
// sowie frühere Spiele und die Sicherung als Datei (Auftrag 3e) und kleine
// Anzeige-Hilfen (Weihnachtszeit, wer führt, Stand des Bonus; Auftrag 4).
// Klassisches Skript (kein ES-Modul), legt genau ein Objekt window.Spiel an.
// Alle Regeln und Summen kommen aus window.Kniffel (kniffel.js); hier wird nur
// verwaltet, wer am Zug ist, was der Verlauf merkt und was gespeichert wird.
window.Spiel = (function () {
  "use strict";

  var K = window.Kniffel;

  // Speicherorte im localStorage der Seite.
  var SCHLUESSEL = "kniffel-blatt";
  var SCHLUESSEL_TEST = "kniffel-blatt-test";   // nur für ?spieler=2 bis 6
  var SCHLUESSEL_PRUEF = "kniffel-blatt-pruef"; // nur für tests.html, nie das Familienspiel
  var SCHLUESSEL_DEFECT = "kniffel-blatt-defekt";
  var VERSION = 1;
  var ARCHIV_VERSION = 1;
  var SICHERUNG_ART = "kniffel-blatt-sicherung";
  var SICHERUNG_VERSION = 1;

  // Deutsche Feldnamen, nur für die Texte im Verlauf („Anna, Einser: 3“).
  var FELD_NAMEN = {
    einser: "Einser", zweier: "Zweier", dreier: "Dreier", vierer: "Vierer",
    fuenfer: "Fünfer", sechser: "Sechser",
    dreierpasch: "Dreierpasch", viererpasch: "Viererpasch", fullhouse: "Full House",
    kleinestrasse: "Kleine Straße", grossestrasse: "Große Straße",
    kniffel: "Kniffel", chance: "Chance", extraKniffel: "Weitere Kniffel"
  };

  function istLeer(wert) {
    return wert === null || wert === undefined;
  }

  // Wert als Text für den Verlauf: leer, gestrichen oder die Zahl.
  function wertText(wert) {
    if (istLeer(wert)) { return "leer"; }
    if (wert === 0) { return "gestrichen"; }
    return String(wert);
  }

  // ---------- Namen ----------
  // Leere Namen werden zu „Spieler N“ (N = Position), doppelte Namen bekommen
  // eine Zahl: aus ["Anna", "", "Anna"] werden Anna, Spieler 2, Anna 2.
  function normalisiereNamen(namen) {
    var belegt = {};
    var ergebnis = [];
    for (var i = 0; i < namen.length; i++) {
      var name = String(namen[i] === undefined || namen[i] === null ? "" : namen[i]).trim();
      if (!name) { name = "Spieler " + (i + 1); }
      if (belegt[name]) {
        var n = 2;
        while (belegt[name + " " + n]) { n++; }
        name = name + " " + n;
      }
      belegt[name] = true;
      ergebnis.push(name);
    }
    return ergebnis;
  }

  // ---------- Spielstand ----------
  // Kennung eines Spiels (Auftrag 3e): bleibt beim Speichern und Laden gleich,
  // damit ein beendetes Spiel nur einmal unter „Frühere Spiele“ steht.
  function neueId() {
    return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // Stand: { id, spieler: [{ name, blatt }], amZug, verlauf, gestartet, letzteNamen }
  function neuesSpiel(namen) {
    var norm = normalisiereNamen(namen);
    var spieler = [];
    for (var i = 0; i < norm.length; i++) {
      spieler.push({ name: norm[i], blatt: K.leeresBlatt() });
    }
    return {
      id: neueId(),
      spieler: spieler,
      amZug: 0,
      verlauf: [],
      gestartet: new Date().toLocaleString("de-DE"),
      letzteNamen: spieler.map(function (s) { return s.name; })
    };
  }

  function kopiereBlatt(blatt) {
    var kopie = {};
    for (var feld in blatt) {
      if (Object.prototype.hasOwnProperty.call(blatt, feld)) { kopie[feld] = blatt[feld]; }
    }
    return kopie;
  }

  // Vollständige Kopie dessen, was der Verlauf zurückholen muss: alle Blätter
  // und wer am Zug ist (ohne den Verlauf selbst, der sonst verschachtelt würde).
  function kopiereKern(zustand) {
    return {
      spieler: zustand.spieler.map(function (s) {
        return { name: s.name, blatt: kopiereBlatt(s.blatt) };
      }),
      amZug: zustand.amZug
    };
  }

  // Jeder Schritt merkt sich vorher den Kern und einen Text.
  function schritt(zustand, text, ausfuehren) {
    zustand.verlauf.push({ vorher: kopiereKern(zustand), text: text });
    ausfuehren();
    return zustand;
  }

  // ---------- Zug ----------
  function hatLeereFelder(zustand, index) {
    var blatt = zustand.spieler[index].blatt;
    for (var i = 0; i < K.FELDER.length; i++) {
      if (istLeer(blatt[K.FELDER[i]])) { return true; }
    }
    return false;
  }

  // Nächster Spieler ab (ab + 1) bis herum, der noch ein leeres Feld hat.
  // Findet niemanden, bleibt der Zug beim bisherigen (Spiel zu Ende).
  function naechsterSpielerMitFeld(zustand, ab) {
    var anzahl = zustand.spieler.length;
    for (var s = 1; s <= anzahl; s++) {
      var i = (ab + s) % anzahl;
      if (hatLeereFelder(zustand, i)) { return i; }
    }
    return ab;
  }

  // true, wenn bei allen Spielern kein Feld mehr leer ist.
  function istSpielVoll(zustand) {
    for (var i = 0; i < zustand.spieler.length; i++) {
      if (hatLeereFelder(zustand, i)) { return false; }
    }
    return true;
  }

  // Kniffel wird leer oder gestrichen: derselbe Schritt setzt weitere Kniffel auf 0.
  function kniffelZuruecksetzen(zustand, index) {
    zustand.spieler[index].blatt.extraKniffel = 0;
  }

  // ---------- Aktionen (jeder ist ein Schritt im Verlauf) ----------
  // Eintragen oder Korrigieren. warLeer && warAmZug -> der Zug wandert weiter.
  function eintragen(zustand, index, feld, wert) {
    var blatt = zustand.spieler[index].blatt;
    var warLeer = istLeer(blatt[feld]);
    var warAmZug = zustand.amZug === index;
    schritt(zustand, zustand.spieler[index].name + ", " + FELD_NAMEN[feld] + ": " + wertText(wert), function () {
      blatt[feld] = wert;
      if (feld === "kniffel" && (wert === 0 || istLeer(wert))) {
        kniffelZuruecksetzen(zustand, index);
      }
      if (warLeer && warAmZug) {
        zustand.amZug = naechsterSpielerMitFeld(zustand, zustand.amZug);
      }
    });
    return zustand;
  }

  // Wurf in ein Feld eintragen: Punkte aus window.Kniffel, weiter Kniffel zählt mit.
  // Ein weiterer Kniffel zählt nur in einem anderen Feld, nicht in Kniffel selbst (K9).
  // Wird Kniffel dabei zu 0, setzt derselbe Schritt die weiteren Kniffel auf 0 (K8).
  function wurfEintragen(zustand, index, feld, wuerfel) {
    var blatt = zustand.spieler[index].blatt;
    var istWeiterer = feld !== "kniffel" && K.istWeitererKniffel(wuerfel, blatt);
    var punkte = K.punkteFuerWurf(feld, wuerfel, blatt);
    var warLeer = istLeer(blatt[feld]);
    var warAmZug = zustand.amZug === index;
    var text = zustand.spieler[index].name + ", " + FELD_NAMEN[feld] + ": " +
      (punkte === 0 ? "gestrichen" : String(punkte)) + (istWeiterer ? " (+1)" : "");
    schritt(zustand, text, function () {
      blatt[feld] = punkte;
      if (istWeiterer) { blatt.extraKniffel = (blatt.extraKniffel || 0) + 1; }
      if (feld === "kniffel" && (punkte === 0 || istLeer(punkte))) {
        kniffelZuruecksetzen(zustand, index);
      }
      if (warLeer && warAmZug) {
        zustand.amZug = naechsterSpielerMitFeld(zustand, zustand.amZug);
      }
    });
    return zustand;
  }

  function streichen(zustand, index, feld) {
    return eintragen(zustand, index, feld, 0);
  }

  // Feld wieder leer machen. Der Zug bleibt, auch wenn das Feld wieder leer ist.
  function leeren(zustand, index, feld) {
    var warAmZug = zustand.amZug === index;
    schritt(zustand, zustand.spieler[index].name + ", " + FELD_NAMEN[feld] + ": leer", function () {
      zustand.spieler[index].blatt[feld] = null;
      if (feld === "kniffel") { kniffelZuruecksetzen(zustand, index); }
      // Kein Zugwechsel: „Leeren“ ändert den Zug nicht.
    });
    return zustand;
  }

  // ---------- Weitere Kniffel ----------
  // „+1“ ist nur erlaubt, wenn im Feld Kniffel 50 steht (Befund K6).
  function kannPlus(zustand, index) {
    return zustand.spieler[index].blatt.kniffel === 50;
  }

  function extraPlus(zustand, index) {
    if (!kannPlus(zustand, index)) { return false; }
    schritt(zustand, zustand.spieler[index].name + ", Weitere Kniffel: " +
      ((zustand.spieler[index].blatt.extraKniffel || 0) + 1), function () {
      zustand.spieler[index].blatt.extraKniffel = (zustand.spieler[index].blatt.extraKniffel || 0) + 1;
    });
    return true;
  }

  function extraMinus(zustand, index) {
    if (!((zustand.spieler[index].blatt.extraKniffel || 0) > 0)) { return false; }
    schritt(zustand, zustand.spieler[index].name + ", Weitere Kniffel: " +
      (zustand.spieler[index].blatt.extraKniffel - 1), function () {
      zustand.spieler[index].blatt.extraKniffel--;
    });
    return true;
  }

  // Namen im Spaltenkopf antippen: dieser Spieler ist jetzt am Zug.
  function wechsleZug(zustand, index) {
    if (index === zustand.amZug) { return false; }
    schritt(zustand, zustand.spieler[index].name + " ist am Zug", function () {
      zustand.amZug = index;
    });
    return true;
  }

  // ---------- Rückgängig ----------
  // Stellt den Stand vor dem letzten Schritt wieder her. true, wenn es klappte.
  function ruegaengig(zustand) {
    if (!zustand.verlauf.length) { return false; }
    var schritt = zustand.verlauf.pop();
    zustand.spieler = schritt.vorher.spieler;
    zustand.amZug = schritt.vorher.amZug;
    return true;
  }

  // ---------- Schrift lesen (Kritzeln mit dem Pencil) ----------
  // Liest den Text, den das iPad aus Handschrift erkannt hat, und prüft ihn
  // gegen das Feld. Rein, ohne DOM. Ergebnisse:
  //   { art: "leer" }
  //   { art: "gestrichen", wert: 0 }
  //   { art: "ok", wert: n }
  //   { art: "nein", wert: n }
  //   { art: "unklar" }
  // Auftrag 3d: Bei Feldern mit festen Punkten (Full House, Straßen, Kniffel)
  // ist ein Haken erlaubt. Ein Haken ist ein kurzes Zeichen ohne Ziffer:
  // 1 oder 2 Zeichen (Array.from, damit ✓ und ✔️ passen) und keine Ziffer
  // 0–9. Ergebnis zusätzlich mit haken: true, in einem festen Feld als
  // { art: "ok", wert: X, haken: true }, sonst { art: "unklar", haken: true }.
  var GESTRICHEN = ["-", "–", "—", "/", "\\", "x", "X", "×", "_", "|"];

  // Typische Verwechslungen aus der Handschrifterkennung ersetzen.
  // Reihenfolge: erst die Buchstaben, die auch Ziffern sind (b, g, q),
  // dann die Großbuchstaben, die als 0, 6 oder 8 gelesen werden.
  // K14: g gehört zu 9 (eine geschriebene 9 sieht aus wie ein g), q ebenso;
  // b und G werden zu 6, B zu 8.
  function ersetzeVerwechslungen(text) {
    return text
      .replace(/[b]/g, "6")
      .replace(/[gq]/g, "9")
      .replace(/[OoDQ]/g, "0")
      .replace(/[Ili]/g, "1")
      .replace(/[Zz]/g, "2")
      .replace(/[Ss]/g, "5")
      .replace(/G/g, "6")
      .replace(/B/g, "8");
  }

  function lies(feld, text) {
    var roh = String(text === undefined || text === null ? "" : text).trim();
    if (!roh) { return { art: "leer" }; }
    if (GESTRICHEN.indexOf(roh) !== -1 || roh === "0") {
      return { art: "gestrichen", wert: 0 };
    }
    // Leerzeichen und Punkte entfernen, Verwechslungen ersetzen.
    var bereinigt = ersetzeVerwechslungen(roh.replace(/[\s.]/g, ""));
    // Ergibt die Ersetzung die Zahl 0 (auch aus O, o, D, Q oder 00), ist es gestrichen.
    if (/^0+$/.test(bereinigt)) {
      return { art: "gestrichen", wert: 0 };
    }
    if (/^\d{1,2}$/.test(bereinigt)) {
      var n = parseInt(bereinigt, 10);
      return K.istErlaubt(feld, n) ? { art: "ok", wert: n } : { art: "nein", wert: n };
    }
    // Haken (Auftrag 3d): 1 oder 2 Zeichen ohne Ziffer, vor „unklar“.
    // Gezählt wird der Text ohne Leerzeichen und Punkte (vor der Ersetzung),
    // damit ✓ und ✔️ (2 Codepoints) passen. Strich-Zeichen und Ersetzungen
    // (Zahlen) sind oben schon behandelt.
    var zeichen = Array.from(roh.replace(/[\s.]/g, ""));
    if (zeichen.length >= 1 && zeichen.length <= 2 && !/[0-9]/.test(zeichen.join(""))) {
      var werte = K.erlaubteWerte(feld);
      // Feste Punkte: genau zwei erlaubte Werte, 0 und X.
      if (werte.length === 2 && werte[0] === 0) {
        return { art: "ok", wert: werte[1], haken: true };
      }
      return { art: "unklar", haken: true };
    }
    return { art: "unklar" };
  }

  // ---------- Spielende (Auftrag 3c) ----------
  // Erste Zeile der Siegerkarte: die Sieger (alle mit Platz 1, in der
  // Reihenfolge der Rangfolge) in einem Gratulationstext.
  // ["Anna"] -> „Herzlichen Glückwunsch, Anna!“
  // ["Anna", "Ben"] -> „Herzlichen Glückwunsch, Anna und Ben!“
  function glueckwunsch(namen) {
    var liste = (namen || []).map(function (n) { return String(n); });
    if (liste.length === 0) { return "Herzlichen Glückwunsch!"; }
    if (liste.length === 1) { return "Herzlichen Glückwunsch, " + liste[0] + "!"; }
    return "Herzlichen Glückwunsch, " +
      liste.slice(0, liste.length - 1).join(", ") + " und " +
      liste[liste.length - 1] + "!";
  }

  // ---------- Anzeige-Hilfen (Auftrag 4) ----------
  // Weihnachtszeit für die Mütze: vom 1. Dezember bis einschließlich 6. Januar.
  function istWeihnachtszeit(datum) {
    var d = datum || new Date();
    return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
  }

  // Wer führt? Alle Spieler mit der höchsten Endsumme, erst ab einem Punkt.
  // Ergebnis: ihre Nummern in der Reihenfolge des Blatts, sonst [].
  function fuehrende(zustand) {
    var hoechste = 0;
    var liste = [];
    zustand.spieler.forEach(function (s, i) {
      var punkte = K.endsumme(s.blatt);
      if (punkte > hoechste) {
        hoechste = punkte;
        liste = [i];
      } else if (punkte > 0 && punkte === hoechste) {
        liste.push(i);
      }
    });
    return liste;
  }

  // Bonus-Zeile: „erreicht“ (35), „verpasst“ (0) oder „offen“ mit noch fehlenden
  // Punkten. Verpasst gilt, sobald 63 selbst mit fünf gleichen Würfeln in allen
  // leeren Feldern oben nicht mehr zu schaffen ist.
  var OBEN = ["einser", "zweier", "dreier", "vierer", "fuenfer", "sechser"];
  function bonusStand(blatt) {
    var summe = K.summeOben(blatt);
    if (summe >= 63) { return { art: "erreicht", noch: 0 }; }
    var moeglich = summe;
    OBEN.forEach(function (feld, i) {
      if (istLeer(blatt[feld])) { moeglich += 5 * (i + 1); }
    });
    return { art: moeglich < 63 ? "verpasst" : "offen", noch: 63 - summe };
  }

  // Text des letzten Schritts für den Knopf, sonst null.
  function letzterSchrittText(zustand) {
    if (!zustand.verlauf.length) { return null; }
    return zustand.verlauf[zustand.verlauf.length - 1].text;
  }

  // ---------- Speichern und Laden ----------
  function speichere(zustand, schluessel) {
    var daten = {
      version: VERSION,
      id: zustand.id,
      spieler: zustand.spieler.map(function (s) {
        return { name: s.name, blatt: kopiereBlatt(s.blatt) };
      }),
      amZug: zustand.amZug,
      verlauf: zustand.verlauf,
      gestartet: zustand.gestartet,
      letzteNamen: zustand.letzteNamen
    };
    try {
      window.localStorage.setItem(schluessel, JSON.stringify(daten));
      return true;
    } catch (fehler) {
      return false;   // z. B. privater Modus oder voller Speicher
    }
  }

  // Ein Blatt ist gültig, wenn jedes Feld leer oder ein erlaubter Wert ist (K10)
  // und extraKniffel fehlt oder eine ganze Zahl ab 0 ist. mussVoll: kein Feld leer.
  function blattGueltig(blatt, mussVoll) {
    if (!blatt || typeof blatt !== "object" || Array.isArray(blatt)) { return false; }
    for (var f = 0; f < K.FELDER.length; f++) {
      var feld = K.FELDER[f];
      var wert = blatt[feld];
      if (istLeer(wert)) {
        if (mussVoll) { return false; }
      } else if (!K.istErlaubt(feld, wert)) {
        return false;
      }
    }
    var extra = blatt.extraKniffel;
    if (!istLeer(extra) &&
        !(typeof extra === "number" && isFinite(extra) && Math.floor(extra) === extra && extra >= 0)) {
      return false;
    }
    return true;
  }

  // Ein Name aus dem Speicher oder einer Datei: Text, nicht leer, höchstens 40 Zeichen.
  function nameGueltig(name) {
    return typeof name === "string" && name.length > 0 && name.length <= 40;
  }

  // Prüft, ob gespeicherte Daten lesbar und in dieser Version sind.
  function istGueltig(daten) {
    if (!daten || typeof daten !== "object" || Array.isArray(daten)) { return false; }
    if (daten.version !== VERSION) { return false; }
    if (!istLeer(daten.id) && typeof daten.id !== "string") { return false; }
    if (!Array.isArray(daten.spieler) || daten.spieler.length < 2 || daten.spieler.length > 6) { return false; }
    for (var i = 0; i < daten.spieler.length; i++) {
      var s = daten.spieler[i];
      if (!s || !nameGueltig(s.name)) { return false; }
      if (!blattGueltig(s.blatt, false)) { return false; }
    }
    if (typeof daten.amZug !== "number" || daten.amZug < 0 || daten.amZug >= daten.spieler.length) { return false; }
    if (!Array.isArray(daten.verlauf)) { return false; }
    return true;
  }

  // Gespeicherte Daten zurück in einen Spielstand.
  function ausDaten(daten) {
    var spieler = daten.spieler.map(function (s) {
      var blatt = K.leeresBlatt();
      for (var feld in s.blatt) {
        if (Object.prototype.hasOwnProperty.call(s.blatt, feld)) { blatt[feld] = s.blatt[feld]; }
      }
      return { name: s.name, blatt: blatt };
    });
    return {
      // Spiele aus der Zeit vor Auftrag 3e haben noch keine Kennung.
      id: (typeof daten.id === "string" && daten.id) ? daten.id : neueId(),
      spieler: spieler,
      amZug: daten.amZug,
      verlauf: daten.verlauf,
      gestartet: daten.gestartet || "",
      letzteNamen: Array.isArray(daten.letzteNamen) ? daten.letzteNamen.slice() : []
    };
  }

  // Liest einen Schlüssel. Ergebnisse:
  //   { status: "leer" }               – nichts gespeichert
  //   { status: "ok", zustand }        – Spielstand geladen
  //   { status: "defekt" }             – Inhalt unter <schluessel>-defekt gehoben
  //   { status: "kein-zugriff" }       – localStorage nicht nutzbar
  function lade(schluessel) {
    var roh;
    try {
      roh = window.localStorage.getItem(schluessel);
    } catch (fehler) {
      return { status: "kein-zugriff" };
    }
    if (roh === null || roh === undefined) { return { status: "leer" }; }
    var daten = null;
    try {
      daten = JSON.parse(roh);
    } catch (fehler) {
      daten = null;
    }
    if (!istGueltig(daten)) {
      // Kaputten Inhalt aufbewahren und den Schlüssel leeren.
      // Für kniffel-blatt ist das kniffel-blatt-defekt; die Prüfschlüssel
      // bekommen so ihren eigenen Ort und berühren das Familienspiel nie.
      try {
        window.localStorage.setItem(schluessel + "-defekt", roh);
        window.localStorage.removeItem(schluessel);
      } catch (fehler2) { /* Speichern klappt nicht: Inhalt ist trotzdem abgelehnt */ }
      return { status: "defekt" };
    }
    return { status: "ok", zustand: ausDaten(daten) };
  }

  // ---------- Frühere Spiele (Auftrag 3e) ----------
  // Beendete Spiele stehen unter <schluessel>-archiv, also für das
  // Familienspiel unter kniffel-blatt-archiv:
  //   { version: 1, spiele: [{ id, ende, spieler: [{ name, blatt }] }] }
  // ende ist die Zeit (ISO-Text), zu der das Spiel zum ersten Mal voll war.
  // Die Liste ist nach ende sortiert, das neueste Spiel zuerst.
  function archivSchluessel(schluessel) {
    return schluessel + "-archiv";
  }

  // Ein Blatt nur mit den bekannten Feldern, in fester Reihenfolge.
  function sauberesBlatt(blatt) {
    var neu = K.leeresBlatt();
    for (var f = 0; f < K.FELDER.length; f++) {
      var feld = K.FELDER[f];
      neu[feld] = istLeer(blatt[feld]) ? null : blatt[feld];
    }
    neu.extraKniffel = istLeer(blatt.extraKniffel) ? 0 : blatt.extraKniffel;
    return neu;
  }

  function kopiereEintrag(eintrag) {
    return {
      id: eintrag.id,
      ende: eintrag.ende,
      spieler: eintrag.spieler.map(function (s) {
        return { name: s.name, blatt: sauberesBlatt(s.blatt) };
      })
    };
  }

  // Ein Eintrag ist gültig mit Kennung, lesbarer Endzeit, 2 bis 6 Spielern
  // und vollen, gültigen Blättern.
  function archivEintragGueltig(eintrag) {
    if (!eintrag || typeof eintrag !== "object" || Array.isArray(eintrag)) { return false; }
    if (typeof eintrag.id !== "string" || !eintrag.id || eintrag.id.length > 60) { return false; }
    if (typeof eintrag.ende !== "string" || isNaN(Date.parse(eintrag.ende))) { return false; }
    if (!Array.isArray(eintrag.spieler) || eintrag.spieler.length < 2 || eintrag.spieler.length > 6) { return false; }
    for (var i = 0; i < eintrag.spieler.length; i++) {
      var s = eintrag.spieler[i];
      if (!s || !nameGueltig(s.name)) { return false; }
      if (!blattGueltig(s.blatt, true)) { return false; }
    }
    return true;
  }

  // Neuestes Spiel zuerst.
  function sortiere(spiele) {
    return spiele.sort(function (a, b) { return Date.parse(b.ende) - Date.parse(a.ende); });
  }

  // Liest die früheren Spiele. Ergebnisse:
  //   { status: "ok", spiele }                – Liste, leer, wenn noch nichts da ist
  //   { status: "defekt", spiele: [] }        – Inhalt unter <schluessel>-archiv-defekt gehoben
  //   { status: "kein-zugriff", spiele: [] }  – localStorage nicht nutzbar
  function archivLesen(schluessel) {
    var ort = archivSchluessel(schluessel);
    var roh;
    try {
      roh = window.localStorage.getItem(ort);
    } catch (fehler) {
      return { status: "kein-zugriff", spiele: [] };
    }
    if (roh === null || roh === undefined) { return { status: "ok", spiele: [] }; }
    var daten = null;
    try {
      daten = JSON.parse(roh);
    } catch (fehler) {
      daten = null;
    }
    var gueltig = !!daten && typeof daten === "object" && daten.version === ARCHIV_VERSION &&
      Array.isArray(daten.spiele) && daten.spiele.every(archivEintragGueltig);
    if (!gueltig) {
      try {
        window.localStorage.setItem(ort + "-defekt", roh);
        window.localStorage.removeItem(ort);
      } catch (fehler2) { /* Speichern klappt nicht: Inhalt ist trotzdem abgelehnt */ }
      return { status: "defekt", spiele: [] };
    }
    return { status: "ok", spiele: sortiere(daten.spiele.map(kopiereEintrag)) };
  }

  function archivSpeichern(schluessel, spiele) {
    try {
      window.localStorage.setItem(archivSchluessel(schluessel),
        JSON.stringify({ version: ARCHIV_VERSION, spiele: spiele.map(kopiereEintrag) }));
      return true;
    } catch (fehler) {
      return false;   // z. B. privater Modus oder voller Speicher
    }
  }

  // Merkt ein beendetes Spiel unter „Frühere Spiele“ oder nimmt es wieder
  // heraus. Voll: Eintrag mit der Kennung des Spiels anlegen oder bei einer
  // Korrektur seine Blätter erneuern; ende bleibt die Zeit, zu der es zum
  // ersten Mal voll war. Nicht voll (zum Beispiel nach Rückgängig): Eintrag
  // entfernen. Schreibt nur, wenn sich etwas ändert. true, wenn nichts schiefging.
  function archivMerken(zustand, schluessel, jetzt) {
    if (!zustand || !zustand.id) { return true; }
    var gelesen = archivLesen(schluessel);
    if (gelesen.status === "kein-zugriff") { return false; }
    var spiele = gelesen.spiele;
    var index = -1;
    for (var i = 0; i < spiele.length; i++) {
      if (spiele[i].id === zustand.id) { index = i; break; }
    }
    if (istSpielVoll(zustand)) {
      var spieler = zustand.spieler.map(function (s) {
        return { name: s.name, blatt: sauberesBlatt(s.blatt) };
      });
      if (index === -1) {
        spiele.push({ id: zustand.id, ende: (jetzt || new Date()).toISOString(), spieler: spieler });
      } else if (JSON.stringify(spiele[index].spieler) === JSON.stringify(spieler)) {
        return true;
      } else {
        spiele[index].spieler = spieler;
      }
    } else {
      if (index === -1) { return true; }
      spiele.splice(index, 1);
    }
    return archivSpeichern(schluessel, sortiere(spiele));
  }

  // ---------- Sicherung als Datei (Auftrag 3e) ----------
  // Inhalt: { art: "kniffel-blatt-sicherung", version: 1, erstellt, spiele }
  function sicherungText(spiele, jetzt) {
    return JSON.stringify({
      art: SICHERUNG_ART,
      version: SICHERUNG_VERSION,
      erstellt: (jetzt || new Date()).toISOString(),
      spiele: spiele.map(kopiereEintrag)
    }, null, 1);
  }

  // Liest den Text einer Sicherungsdatei. Ergebnisse:
  //   { status: "ok", spiele }  – alle Einträge gültig, neuestes zuerst
  //   { status: "falsch" }      – keine Kniffel-Sicherung, andere Version oder ein Eintrag ungültig
  function sicherungLesen(text) {
    var daten = null;
    try {
      daten = JSON.parse(String(text));
    } catch (fehler) {
      return { status: "falsch" };
    }
    if (!daten || typeof daten !== "object" || Array.isArray(daten) ||
        daten.art !== SICHERUNG_ART || daten.version !== SICHERUNG_VERSION ||
        !Array.isArray(daten.spiele) || !daten.spiele.every(archivEintragGueltig)) {
      return { status: "falsch" };
    }
    return { status: "ok", spiele: sortiere(daten.spiele.map(kopiereEintrag)) };
  }

  // Fügt Spiele aus einer Sicherung zu den vorhandenen hinzu. Ein Spiel, das
  // schon da ist (gleiche Kennung), bleibt, wie es ist. Ergebnis:
  //   { spiele, neu, schonDa }   spiele: neuestes zuerst
  function archivZusammenfuehren(vorhanden, dazu) {
    var bekannt = Object.create(null);
    var spiele = vorhanden.map(function (eintrag) {
      bekannt[eintrag.id] = true;
      return kopiereEintrag(eintrag);
    });
    var neu = 0;
    var schonDa = 0;
    dazu.forEach(function (eintrag) {
      if (bekannt[eintrag.id]) { schonDa++; return; }
      bekannt[eintrag.id] = true;
      spiele.push(kopiereEintrag(eintrag));
      neu++;
    });
    return { spiele: sortiere(spiele), neu: neu, schonDa: schonDa };
  }

  // Dateiname mit dem Tag: kniffel-sicherung-2026-12-21.json
  function sicherungDateiname(jetzt) {
    var d = jetzt || new Date();
    function zwei(n) { return (n < 10 ? "0" : "") + n; }
    return "kniffel-sicherung-" + d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" +
      zwei(d.getDate()) + ".json";
  }

  return {
    SCHLUESSEL: SCHLUESSEL,
    SCHLUESSEL_TEST: SCHLUESSEL_TEST,
    SCHLUESSEL_PRUEF: SCHLUESSEL_PRUEF,
    SCHLUESSEL_DEFECT: SCHLUESSEL_DEFECT,
    VERSION: VERSION,
    FELD_NAMEN: FELD_NAMEN,
    normalisiereNamen: normalisiereNamen,
    neuesSpiel: neuesSpiel,
    hatLeereFelder: hatLeereFelder,
    istSpielVoll: istSpielVoll,
    naechsterSpielerMitFeld: naechsterSpielerMitFeld,
    eintragen: eintragen,
    wurfEintragen: wurfEintragen,
    streichen: streichen,
    leeren: leeren,
    kannPlus: kannPlus,
    extraPlus: extraPlus,
    extraMinus: extraMinus,
    wechsleZug: wechsleZug,
    ruegaengig: ruegaengig,
    glueckwunsch: glueckwunsch,
    istWeihnachtszeit: istWeihnachtszeit,
    fuehrende: fuehrende,
    bonusStand: bonusStand,
    letzterSchrittText: letzterSchrittText,
    lies: lies,
    speichere: speichere,
    lade: lade,
    archivSchluessel: archivSchluessel,
    archivLesen: archivLesen,
    archivSpeichern: archivSpeichern,
    archivMerken: archivMerken,
    archivZusammenfuehren: archivZusammenfuehren,
    sicherungText: sicherungText,
    sicherungLesen: sicherungLesen,
    sicherungDateiname: sicherungDateiname
  };
})();
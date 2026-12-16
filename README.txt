StudyLab 1.0.1 – modulární PWA

1. Rozbal celý ZIP. Složky a soubory ponech pohromadě.
2. Počítač bez hostingu: pokud máš Python 3, spusť spustit.py (nebo v této složce python spustit.py). Otevře se http://localhost:8765/. Server běží pouze na tvém počítači.
3. Mobil: PWA vyžaduje HTTPS. Pro mobil lze volitelně použít bezplatný statický HTTPS hosting (např. GitHub Pages; veřejná publikace může zpřístupnit studijní materiály, proto jen pokud k tomu máš oprávnění). Nahraj celý obsah složky. V Chrome použij Instalovat aplikaci; na iOS Safari Sdílet > Přidat na plochu. Samotné otevření index.html z disku není podporovaný způsob PWA.
4. Po prvním otevření na HTTPS/localhost rozbal Instalace a offline knihovna. Jádro se uloží automaticky. Pro všechny obrazové stránky stiskni Uložit všechny obrazové strany offline a vyčkej na 818/818. Poté aplikace funguje offline, dokud prohlížeč cache nesmaže.
5. Před přechodem exportuj zálohu ze starší verze a v Nastavení ji importuj. Úložiště je oddělené podle adresy a zařízení. Automatická synchronizace není implementována.
6. Bez Pythonu, serveru či hostingu použij samostatný soubor StudyLab_1.0.html (dodáván zvlášť).

Obsah zůstává beze změny. Moduly/swi/data.js obsahuje otázky, texty a relativní odkazy na obrázky; obrázky se načítají jednotlivě. Další vlastní předměty lze nadále přidávat v Nastavení.

Novinky: průvodce, klávesové zkratky, přejmenování a samostatný export vlastních předmětů.

IPHONE: po instalaci otevři ikonu StudyLab, ulož knihovnu a importuj zálohu až v ní. Ověř v režimu letadlo, že fungují otázky i obrázky; po opětovném spuštění zkontroluj pokrok. Skutečný WebKit nebylo možné v testovacím prostředí spustit.
StudyLab 1.0.1 – iPhone Edition.

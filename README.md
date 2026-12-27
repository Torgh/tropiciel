<h1><img src="public/icon.svg" alt="" width="44" height="44" align="top"> Tropiciel <a href="https://github.com/sponsors/Torgh"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/sponsor-dark.svg"><img src="docs/sponsor.svg" alt="Wesprzyj Tropiciela" width="96" height="28" align="right"></picture></a></h1>

**Szukaj pracy z planem, a nie w dwudziestu otwartych kartach.** Oferty z wielu miejsc trafiają na jedną tablicę, a Claude ocenia je względem Twojego CV, przygotowuje dokumenty i pilnuje, komu trzeba odpisać.

[Szybki start](#szybki-start) · [Praca z Claude](#praca-z-claude) · [Nie tylko IT](#nie-tylko-it) · [Bezpieczeństwo](#bezpieczeństwo) · [**Podręcznik (wiki)**](https://github.com/Torgh/tropiciel/wiki)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/zrzuty/dzis-ciemny.png">
  <img src="docs/zrzuty/dzis.png" alt="Ekran Dziś: od czego zacząć, co zrobić potem i najlepsze nowe oferty">
</picture>

Darmowy i otwarty, działa na Twoim komputerze, bez konta i bez klucza API. Interfejs jest po polsku. Zrzuty pokazują dane testowe z fikcyjnymi firmami.

## Dlaczego Tropiciel

- **Wiesz, od czego zacząć.** Ekran Dziś pokazuje jedną najważniejszą rzecz i kilka następnych: jutrzejszą rozmowę, wygasającą ofertę, firmę, która milczy od tygodnia.
- **Czytasz tylko oferty, które mają sens.** Tropiciel skanuje Just Join IT, No Fluff Jobs i Bulldogjob, a Claude ocenia dopasowanie od 0 do 100 i mówi wprost, czego brakuje.
- **Aplikujesz szybciej.** Jeden przycisk przygotowuje CV pod ofertę, list, odpowiedzi do formularza i wiadomość do rekrutera, na podstawie Twojego prawdziwego doświadczenia.
- **Znasz swoją stawkę.** Każda oferta z widełkami pokazuje szacunek na rękę, B2B i UoP porównasz w kalkulatorze, a przy negocjacjach dostajesz konkretną kwotę z argumentami.
- **Uczysz się na własnych aplikacjach.** Widzisz, co prowadzi do rozmów, jakich umiejętności najczęściej brakuje i które ogłoszenia wiszą podejrzanie długo.
- **Ty decydujesz.** Tropiciel przygotowuje aplikacje i wiadomości, ale wysyłasz je sam(a).

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/zrzuty/skrzynka.png" alt="Skrzynka: lista nowych ofert z oceną i otwarta oferta obok"></td>
    <td width="50%" valign="top"><img src="docs/zrzuty/kanban.png" alt="Pipeline jako kanban: Ciekawe, Aplikuję, Wysłane, Rozmowy, Oferta"></td>
  </tr>
  <tr>
    <td align="center"><em>Skrzynka: szybka decyzja z klawiatury</em></td>
    <td align="center"><em>Pipeline: każda aplikacja na swoim etapie</em></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/zrzuty/wyslij.png" alt="Strona wysyłania jednej aplikacji z kontrolą CV"></td>
    <td width="50%" valign="top"><img src="docs/zrzuty/kalkulator.png" alt="Kalkulator: UoP i trzy formy B2B obok siebie"></td>
  </tr>
  <tr>
    <td align="center"><em>Wysyłka: CV, kontakt i formularz po kolei</em></td>
    <td align="center"><em>Kalkulator: ile zostaje na rękę</em></td>
  </tr>
</table>

## Szybki start

Potrzebujesz [Bun](https://bun.sh) i Node.js 20.9 lub nowszego.

```bash
git clone https://github.com/Torgh/tropiciel.git
cd tropiciel
bun install
bun run demo         # 9 przykładowych ofert, usuniesz je przez: bun run demo:clear
bun run dev          # http://127.0.0.1:3100, tylko na tym komputerze
```

Otwórz http://127.0.0.1:3100 i rozejrzyj się po danych testowych. Potem wgraj CV i ustaw, czego szukasz, w **Ustawieniach**. Ekran Dziś poprowadzi Cię listą „Zacznij tutaj”.

## Praca z Claude

Podłącz Tropiciela do Claude Code i pisz zwykłym językiem. Wystarczy **Twoja subskrypcja, bez klucza API**, a zmiany widzisz na tablicy na żywo:

> *„Co nowego w Tropicielu?”*<br>
> *„Dodaj tę ofertę do Tropiciela”* i link albo zrzut ekranu<br>
> *„Przygotuj mnie do rozmowy w tej firmie.”*

```bash
claude mcp add --scope user tropiciel -e TROPICIEL_HOME=<folder z danymi> -- <ścieżka do bun> <repo>/mcp/server.ts
```

Folder z danymi musi być ten sam, którego używa tablica, domyślnie `~/.tropiciel`. Tablica, skan i kalkulator działają także bez Claude. Wszystkie narzędzia: [Praca z Claude](https://github.com/Torgh/tropiciel/wiki/Praca-z-Claude).

## Nie tylko IT

Skan obejmuje portale IT, ale na tablicę trafi oferta z dowolnej branży. Ocena, dokumenty, przypomnienia i kalkulator działają dla niej tak samo.

| Skąd | Jak dodać |
|---|---|
| **Just Join IT, No Fluff Jobs, Bulldogjob** | Skan robi to sam. |
| **LinkedIn, strona firmy** | Wklej link albo wyślij Claude zrzut ekranu. |
| **Pracuj.pl, theprotocol.it, OLX** | Wyślij zrzut ekranu. Te portale blokują automaty, a Tropiciel tego nie obchodzi. |
| **Alert e-mail** | Zapisz wiadomość jako plik .eml i podaj Claude ścieżkę. Dostęp do poczty nie jest potrzebny. |

Więcej: [Skanowanie i filtry](https://github.com/Torgh/tropiciel/wiki/Skanowanie-i-filtry).

## Podręcznik

| | |
|---|---|
| **Na co dzień** | [Codzienna praca](https://github.com/Torgh/tropiciel/wiki/Codzienna-praca) · [Skanowanie i filtry](https://github.com/Torgh/tropiciel/wiki/Skanowanie-i-filtry) · [Ocena dopasowania](https://github.com/Torgh/tropiciel/wiki/Ocena-dopasowania) · [Aplikacja krok po kroku](https://github.com/Torgh/tropiciel/wiki/Aplikacja-krok-po-kroku) · [Kalkulator B2B i UoP](https://github.com/Torgh/tropiciel/wiki/Kalkulator-B2B-i-UoP) · [Rynek](https://github.com/Torgh/tropiciel/wiki/Rynek) |
| **Konfiguracja** | [Instalacja i pierwsze kroki](https://github.com/Torgh/tropiciel/wiki/Instalacja-i-pierwsze-kroki) · [Praca z Claude](https://github.com/Torgh/tropiciel/wiki/Praca-z-Claude) · [Automatyzacja w Windows](https://github.com/Torgh/tropiciel/wiki/Automatyzacja-Windows) · [Dane i kopie zapasowe](https://github.com/Torgh/tropiciel/wiki/Dane-i-kopie-zapasowe) |
| **Praca nad kodem** | [Kod i testy](https://github.com/Torgh/tropiciel/wiki/Kod-i-testy): budowa, polecenia i zasady zmian. `bun run check` uruchamia te same kroki, które musi przejść każdy pull request. Jak zgłosić błąd albo wysłać zmianę: [Współpraca](CONTRIBUTING.md). |

## Bezpieczeństwo

Tropiciel to **osobista aplikacja lokalna**:

- Serwer nasłuchuje tylko na `127.0.0.1`.
- Oferty, profil i CV leżą w jednym folderze na Twoim dysku, poza repozytorium.
- Treść CV i ofert trafia do Claude tylko wtedy, gdy dla Ciebie pracuje.
- Tablica odpowiada tylko na żądania skierowane do `localhost`, co chroni przed DNS rebinding.
- Zmiany przyjmuje wyłącznie od samej siebie, więc inna strona otwarta w przeglądarce niczego nie zapisze ani nie usunie.
- Tropiciel nie ma narzędzia do wysyłania aplikacji ani wiadomości.

Nie wystawiaj tej aplikacji do internetu w obecnej postaci. Znalazłeś(-aś) lukę? [Zgłoś ją prywatnie](SECURITY.md).

## Zastrzeżenia

Kwoty na rękę to **szacunek według przepisów na 2026 r.**, bez ulg i wspólnego rozliczenia. Nie zastępują rozmowy z księgową lub księgowym. Ocena dopasowania i dokumenty od Claude mogą zawierać błędy, więc przeczytaj je przed wysłaniem.

## Wesprzyj Tropiciela

Tropiciel jest darmowy i otwarty. Jeśli pomógł Ci znaleźć pracę, możesz [wesprzeć jego rozwój](https://github.com/sponsors/Torgh). Pomaga też gwiazdka albo [zgłoszenie błędu](https://github.com/Torgh/tropiciel/issues).

## Licencja

Copyright © 2026 Krzysztof Liszankowski

[AGPL-3.0-or-later](LICENSE): możesz używać, zmieniać i rozpowszechniać kod. Zmienione wersje, także udostępniane innym przez sieć, publikujesz z kodem źródłowym na tej samej licencji. Program jest udostępniany bez żadnej gwarancji.

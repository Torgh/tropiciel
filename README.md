<p align="center">
  <img src="public/icon.svg" alt="" width="96" height="96">
</p>

<h1 align="center">Tropiciel</h1>

<p align="center">
  <b>Szukaj pracy z planem, a nie w dwudziestu otwartych kartach.</b><br>
  Oferty z wielu miejsc na jednej tablicy, a Claude ocenia je względem Twojego CV,<br>
  przygotowuje dokumenty i pilnuje, komu trzeba odpisać.
</p>

<p align="center">
  <a href="https://github.com/Torgh/tropiciel/actions/workflows/ci.yml"><img src="https://github.com/Torgh/tropiciel/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

<p align="center">
  <a href="#wypróbuj-w-kilka-minut">Wypróbuj</a> ·
  <a href="https://github.com/Torgh/tropiciel/wiki">Dokumentacja</a> ·
  <a href="LICENSE">Licencja</a>
</p>

![Ekran Dziś: od czego zacząć, co zrobić potem i najlepsze nowe oferty](docs/zrzuty/dzis.png)

## Co zyskujesz

- **Wiesz, od czego zacząć.** Ekran Dziś pokazuje jedną najważniejszą rzecz i kilka następnych: jutrzejszą rozmowę, wygasającą ofertę, firmę, która milczy od tygodnia.
- **Czytasz tylko oferty, które mają sens.** Tropiciel skanuje Just Join IT, No Fluff Jobs i Bulldogjob, a Claude ocenia dopasowanie od 0 do 100 i mówi wprost, czego brakuje.
- **Aplikujesz szybciej.** Jeden przycisk przygotowuje CV pod ofertę, list, odpowiedzi do formularza i wiadomość do rekrutera, na podstawie Twojego prawdziwego doświadczenia.
- **Znasz swoją stawkę.** Każda oferta z widełkami pokazuje szacunek na rękę, B2B i UoP porównasz w kalkulatorze, a przy negocjacjach dostajesz konkretną kwotę z argumentami.
- **Uczysz się na własnych aplikacjach.** Widzisz, co prowadzi do rozmów, jakich umiejętności najczęściej brakuje i które ogłoszenia wiszą podejrzanie długo.

**Nie tylko IT.** Ofertę z LinkedIna, Pracuj.pl czy strony firmy dodasz zrzutem ekranu, linkiem albo ręcznie, z dowolnej branży.

## Zobacz

| Skrzynka: szybka decyzja z klawiatury | Pipeline: każda aplikacja na swoim etapie |
|---|---|
| ![Lista nowych ofert z oceną i otwarta oferta obok](docs/zrzuty/skrzynka.png) | ![Kanban: Ciekawe, Aplikuję, Wysłane, Rozmowy, Oferta](docs/zrzuty/kanban.png) |

| Wysyłka: CV, kontakt i formularz po kolei | Kalkulator: ile zostaje na rękę |
|---|---|
| ![Strona wysyłania jednej aplikacji z kontrolą CV](docs/zrzuty/wyslij.png) | ![UoP i trzy formy B2B obok siebie](docs/zrzuty/kalkulator.png) |

Zrzuty pokazują dane testowe z fikcyjnymi firmami.

## Ty decydujesz

- **Nic nie wychodzi bez Ciebie.** Tropiciel przygotowuje aplikacje i wiadomości, ale wysyłasz je sam(a).
- **Dane są na Twoim dysku.** Bez konta i bez chmury Tropiciela. Treść CV i ofert trafia do Claude tylko wtedy, gdy dla Ciebie pracuje.
- **Bez klucza API.** Claude działa w ramach Twojej subskrypcji, przez Claude Code. Tablica, skan i kalkulator działają także bez niego.
- **Bez dostępu do poczty.** Wystarczy zrzut ekranu, link albo zapisany e-mail.

## Wypróbuj w kilka minut

Potrzebujesz [Bun](https://bun.sh) i Node 20.9 lub nowszego.

```bash
git clone https://github.com/Torgh/tropiciel.git
cd tropiciel
bun install
bun run demo     # 9 przykładowych ofert, usuniesz je przez: bun run demo:clear
bun run dev      # http://127.0.0.1:3100
```

Podoba się? [Wgraj CV i podłącz Claude](https://github.com/Torgh/tropiciel/wiki/Instalacja-i-pierwsze-kroki), a potem napisz do niego: **„co nowego w Tropicielu?”**

## Dowiedz się więcej

- [Codzienna praca](https://github.com/Torgh/tropiciel/wiki/Codzienna-praca): widoki i skróty klawiszowe
- [Skanowanie i filtry](https://github.com/Torgh/tropiciel/wiki/Skanowanie-i-filtry): skąd biorą się oferty
- [Aplikacja krok po kroku](https://github.com/Torgh/tropiciel/wiki/Aplikacja-krok-po-kroku): od researchu firmy do negocjacji
- [Automatyzacja w Windows](https://github.com/Torgh/tropiciel/wiki/Automatyzacja-Windows): skan o stałych godzinach
- [Kod i testy](https://github.com/Torgh/tropiciel/wiki/Kod-i-testy): jeśli chcesz coś zmienić

[Cała dokumentacja na wiki](https://github.com/Torgh/tropiciel/wiki)

## Licencja

[AGPL-3.0-or-later](LICENSE): możesz używać, zmieniać i rozpowszechniać kod, a zmienione wersje udostępniasz na tej samej licencji.

# Bezpieczeństwo

## Zgłaszanie luki

**Nie otwieraj publicznego zgłoszenia.** Zgłoś lukę prywatnie przez
[Report a vulnerability](https://github.com/Torgh/tropiciel/security/advisories/new). Zobaczy ją tylko opiekun projektu.

Napisz, co mógłby zrobić atakujący, jak to powtórzyć i której wersji (commita) używasz. Nie dołączaj prawdziwego CV,
ofert, e-maili ani kluczy.

Tropiciela rozwija jedna osoba w wolnym czasie. Odpowiedź przyjdzie tak szybko, jak to możliwe, a jeśli chcesz,
Twoje nazwisko znajdzie się w opisie poprawki.

## Wspierane wersje

Poprawki bezpieczeństwa trafiają tylko do `main`.

## Co jest luką

Tropiciel to osobista aplikacja na Twoim komputerze: zobacz [zasady bezpieczeństwa](README.md#bezpieczeństwo).
Luką jest na przykład:

- strona internetowa, oferta albo zapisany e-mail, które mogą odczytać lub zmienić Twoje oferty, ustawienia albo CV
- treść ogłoszenia, która skłania Claude do działania poza narzędziami, jakie dostaje przy pracy bez nadzoru
- sposób na obejście ograniczenia do `localhost`

Wystawianie serwera do internetu nie jest wspierane, więc problemy, które tego wymagają, nie są lukami. Zwykłe
zgłoszenie na ich temat jest mile widziane.

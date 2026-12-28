# Padrão dos documentos em PDF

Todo PDF passa por `src/pdf/pdfEngine.js`. As telas nunca desenham PDF: elas montam um `PrintableDocument` em `src/domain/printableDocuments.js`.

## Estrutura

1. **Timbre:** nome, área, CRP e contato do profissional. O nome PsiNote não aparece no documento.
2. **Título** e, nos documentos internos, o aviso de sigilo.
3. **Quadro de identificação,** entre fios finos.
4. **Texto,** com listas alinhadas e parágrafos separados.
5. **Fecho:** local, data e assinatura.
6. **Rodapé:** página e total. Documentos para assinar reservam rubrica da primeira à penúltima página, conforme a Resolução CFP 06/2019.

## Medidas

| Elemento | Fonte | Corpo |
|---|---|---|
| Título | Newsreader Medium | 22 pt |
| Seção | Newsreader Medium | 13,5 pt |
| Texto | Newsreader Regular | 11,6 pt |
| Rótulos | Inter SemiBold | 7,8 pt |
| Rodapé | Inter Regular | 7,6 pt |

A4, margens laterais de 28 mm. O verde `#176b62` aparece só no fio do timbre e nos títulos de seção.

## Regras de paginação

- O título de uma seção nunca fica no fim da página.
- Um parágrafo não deixa linha isolada.
- A assinatura leva consigo as três últimas linhas do texto.
- Tabelas repetem o cabeçalho na página seguinte.

## Símbolos

As fontes embutidas cobrem o português e o alfabeto latino estendido. Um emoji ou símbolo sem fonte interrompe a geração com aviso, para que nada suma do documento em silêncio.

## Novo tipo de documento

Crie uma função que devolva um `PrintableDocument` e inclua-a em `tests/unit/printableDocuments.test.mjs`.

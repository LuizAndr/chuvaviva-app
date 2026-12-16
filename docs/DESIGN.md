# Design do Olho na Cheia

O Olho na Cheia é uma ferramenta de serviço público usada na rua, com pressa e às vezes com chuva na tela. O visual segue isso: parece um painel da Defesa Civil, não uma landing page.

## Regras

**Cor tem significado.** As únicas cores fortes são as dos níveis de risco, na mesma escala dos avisos do INMET:

| Nível | Cor | Texto sobre a cor |
|---|---|---|
| Normal | `#2f7d4f` | branco |
| Atenção | `#f2c200` (amarelo) | escuro |
| Alerta | `#e8741c` (laranja) | escuro |
| Emergência | `#c62a1f` (vermelho) | branco |

O azul `#0d4d8c` é só para ação (botão principal, item selecionado, aba ativa). Fundo e texto são neutros. Nenhum gradiente.

**Listas, não cartões.** Pontos, avisos e cidades são linhas dentro de uma lista com divisórias. A faixa colorida à esquerda de cada linha indica o nível de risco e só aparece quando há nível. Cartão com borda e sombra só para o que flutua (folhas inferiores, controles do mapa).

**O número é o protagonista.** Altura da água, chuva e chance de alagar aparecem grandes, em negrito, com a unidade menor ao lado. Números no formato brasileiro (`6,4 mm/h`), com `fmt()` do `main.js`.

**A faixa de status responde à pergunta principal.** O topo do mapa diz em uma frase se há perigo e onde ("Emergência em 4 pontos"), e o fundo dela é a cor do nível.

**Raios pequenos e variados.** 6 px em botões e listas, 3 px em etiquetas, 14 px só nas folhas inferiores. Nada de pílulas em tudo.

**Tipografia do sistema.** Fonte nativa do aparelho, hierarquia por tamanho e peso. Títulos em caixa normal (nada de CAIXA ALTA espaçada). Monoespaçada não é usada.

**Texto direto e honesto.** Frases curtas, em português do dia a dia ("Até onde chega a água", "Não dá pra passar"). Quando um dado é estimado, o app diz que é estimado e de onde veio. Nada de "sensores" quando não há sensores. Sem emoji e sem ✓ em botões.

**Movimento mínimo.** Só a folha inferior desliza e o carregamento pulsa. Respeita `prefers-reduced-motion`.

## Antes de mudar a interface

1. A cor nova significa alguma coisa? Se não, use neutro.
2. Isso precisa ser um cartão, ou pode ser uma linha de lista?
3. O número mais importante da tela está maior que o resto?
4. O texto soaria natural dito em voz alta por alguém de Porto Alegre ou Recife?
5. Funciona no tema escuro e com 48 px de área de toque?

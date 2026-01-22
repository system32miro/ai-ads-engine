# Ads no ChatGPT (Free e Go), explicado sem “tecnês”
*Um guia curto para pessoas não técnicas entenderem o que muda e como funciona.*

> Este texto explica o sistema de ads de forma simples, com base no que foi observado na app (Android) e no padrão típico de rollouts.  
> Não é documentação oficial e pode mudar com o tempo.

---

## O que vai mudar (em 30 segundos)

- Alguns utilizadores dos planos **Free** e **Go** poderão ver **cartões patrocinados** em certas respostas.
- Os anúncios aparecem **separados e rotulados** (por exemplo “Patrocinado/Sponsored”), para não se confundirem com a resposta.
- O sistema é ativado **gradualmente** (não aparece para toda a gente ao mesmo tempo).

---

## Onde os anúncios aparecem (de forma simples)

Pensa no ChatGPT como um “chat” onde, por vezes, pode surgir um **bloco extra** entre partes da resposta — esse bloco é o anúncio.

Normalmente faz mais sentido aparecer quando a conversa envolve **pesquisa/recomendações** (ex.: “melhores hotéis”, “melhor portátil para…”, “onde comprar…”).

### Diagrama (visão simples)

```mermaid
flowchart TB
  Q["Tu fazes uma pergunta"] --> R["ChatGPT responde"]
  R -->|às vezes| AD["Bloco patrocinado (rotulado)"]
  AD --> NEXT["Continuas a conversa normalmente"]
```

---

## Como o sistema decide “mostrar ou não mostrar”

Em vez de ligar ads para toda a gente de uma vez, é comum fazer um rollout com critérios:

- **Plano**: Free/Go primeiro
- **País**: começa num país, depois expande
- **Percentagem**: começa com poucos utilizadores, aumenta com o tempo
- **Cenário**: mais provável em respostas com pesquisa/recomendações

### Diagrama (decisão simplificada)

```mermaid
flowchart TD
  A["Nova pergunta"] --> B{"Resposta envolve pesquisa/recomendação?"}
  B -->|Não| N["Sem ads"]
  B -->|Sim| C{"Estás no rollout? (plano/país/%)"}
  C -->|Não| N
  C -->|Sim| D["Pode aparecer um bloco patrocinado"]
```

---

## O anúncio muda a resposta?

A forma “saudável” de implementar ads num assistente é:

- **Resposta normal** continua a ser resposta normal
- **Ad** aparece como **um módulo separado**, com rótulo e formatação própria

Ou seja: o anúncio é um “extra” visível — não é “texto escondido” misturado no conteúdo.

---

## O que acontece quando clicas num anúncio?

De forma simples:

1) tu tocas/clicas no cartão patrocinado,  
2) o ChatGPT abre um **site** (normalmente num browser embutido no telemóvel),  
3) o sistema regista que houve um clique (para medir se os ads estão a funcionar).

### Diagrama (clique)

```mermaid
sequenceDiagram
  participant You as Tu
  participant App as App ChatGPT
  participant Web as Site do anunciante
  You->>App: Clicas no anúncio
  App->>Web: Abre a página (browser)
  App-->>App: Regista o clique (métrica)
```

---

## Privacidade (o que normalmente interessa)

Sem entrar em detalhes técnicos, existem dois conceitos importantes:

- **Rotulagem e separação**: o anúncio é identificado como tal.
- **Controlo de personalização**: sistemas modernos incluem opções do tipo “limitar tracking/personalização”.

O que **não** dá para concluir só por “ver a app” é exatamente:
- que dados são usados para personalização,
- como o targeting é calculado no backend,
- quais os parceiros de ads.

Esses detalhes dependem muito da política e da configuração do rollout.

---

## Por que “Free e Go” (e não os planos pagos)?

É um padrão comum em produtos digitais:

- **planos gratuitos/low-cost**: ads ajudam a financiar o serviço e expandir acesso
- **planos pagos**: removem ads (ou reduzem ao mínimo)

---

## Como reconhecer um anúncio

Em geral, procura:

- rótulo (“Patrocinado”, “Sponsored”, “Anúncio”, etc.)
- layout de “cartão”/carrossel
- link explícito para um site externo

Se não estiver claramente rotulado, isso é um sinal de má implementação — e tende a ser corrigido rapidamente em rollouts.

---

## FAQ rápido

**Vou ver ads sempre?**  
Não. Rollouts começam pequenos e dependem de contexto/eligibilidade.

**Aparece no meio de qualquer conversa?**  
Tipicamente, não. O cenário mais natural é pesquisa/recomendações.

**Dá para desligar?**  
O mais comum é haver controlo sobre **personalização/tracking**, mas “desligar totalmente” costuma estar associado a planos sem ads.

**Isto é definitivo?**  
O formato pode mudar bastante nas primeiras semanas (testes A/B e ajustes).


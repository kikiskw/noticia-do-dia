# Relatório de segurança — Notícia do Dia

**Data:** 12/12/2026

**Escopo:** arquivos estáticos HTML, CSS e JavaScript; workflows e configuração do GitHub Pages presentes nesta pasta.

## Resumo executivo

A revisão não identificou vulnerabilidades exploráveis nos arquivos analisados. A interface cria elementos DOM e preenche texto com `textContent`, valida URLs externas como HTTPS, limita o tamanho da busca e aplica CSP e política de referrer. Os workflows existentes usam permissões restritas e fixam as GitHub Actions por SHA.

Foi adicionada uma proteção de disponibilidade no cliente: as consultas de notícias e mercado agora têm timeout, e respostas de uma consulta cancelada não substituem o estado mais recente da tela.

O player privado foi removido da página pública e preparado para a rota `/tv`, atendida por `cloudflare/tv-worker.js`. A rota **não está ativa ainda**: requer publicação do Worker, vínculo do namespace KV `TV_LOGIN_ATTEMPTS` e configuração de secrets no Cloudflare. Pode ser usado um endereço `workers.dev` ou uma rota em domínio próprio. Até essa configuração, o acesso falha fechado. A página agora também apresenta canais públicos oficiais em iframe separado; esses canais não usam credenciais e podem bloquear incorporação conforme suas próprias políticas.

Esta pasta não contém metadados Git, manifesto npm ou testes automatizados. As configurações privadas do repositório, os alertas do GitHub e o estado efetivo do deployment não puderam ser verificados localmente.

## Achados e riscos residuais

| # | Severidade | Arquivo/escopo | Situação | Recomendação |
|---|---|---|---|---|
| 1 | ⚪ LOW | `index.html` — CSP via `<meta>` | A CSP não fornece todos os controles de cabeçalho; `frame-ancestors` não funciona quando enviada por `<meta>`. | Para proteção completa contra framing e cabeçalhos como HSTS e `X-Content-Type-Options`, usar proxy/CDN com configuração de headers. |
| 2 | 🟡 MEDIUM | Configurações do GitHub — não verificáveis nesta pasta | Não foi possível confirmar regras da branch `main`, alertas do Dependabot, secret scanning, push protection, HTTPS do Pages nem os resultados dos workflows. | Conferir as configurações e os workflows no repositório publicado; os arquivos locais, sozinhos, não ativam todos os controles da conta. |
| 3 | 🟡 MEDIUM | APIs e iframe de terceiros | Notícias, cotações e transmissão dependem de serviços externos. Falhas, cotas, mudanças de API e disponibilidade desses serviços estão fora do controle do site. | Manter timeouts, monitorar erros e, se o tráfego crescer, intermediar as APIs por um serviço/edge worker com cache compartilhado e rate limiting. |
| 4 | ⚪ LOW | `script.js` — limite de requisições | O intervalo de atualização e o cooldown no navegador reduzem chamadas acidentais, mas podem ser contornados pelo usuário e não substituem rate limiting no servidor. | Aplicar limites no proxy/edge se a cota ou a disponibilidade das APIs se tornar um problema. |

Nenhum segredo, token ou chave de API foi encontrado nos arquivos examinados. Não há manifesto npm nem dependências JavaScript instaladas a auditar; o Dependabot existente cobre GitHub Actions.

## Correções aplicadas

- Consultas de notícias: timeout de 15 segundos.
- Consultas de mercado: timeout de 10 segundos.
- Respostas de consultas abortadas ou substituídas são ignoradas para evitar estado antigo na interface.
- Erros continuam sendo apresentados com mensagens genéricas, sem expor detalhes técnicos ao visitante.
- O iframe e os links diretos da TV foram removidos da página estática pública; a navegação aponta para `/tv`.
- Adicionado um Cloudflare Worker com formulário de login validado no servidor; só entrega o player após autenticar secrets fora do código.
- O login cria cookie de sessão HMAC assinado, `HttpOnly`, `Secure`, `SameSite=Strict`, com validade de 30 minutos; há ação para encerrar a sessão.
- O Worker conta falhas por endereço IP em KV e bloqueia novas tentativas por 15 minutos após três erros.
- O Worker retorna `503` se secrets/configuração faltarem, não permite cache público e adiciona CSP e cabeçalhos de segurança.

## Proteções verificadas no código

- Renderização de conteúdo externo com elementos DOM e `textContent`; não foram encontrados usos de `innerHTML`, `eval()` ou `Function()`.
- Busca com `maxlength`, remoção de caracteres de controle e limite de tamanho.
- Links externos aceitos somente com HTTPS e abertos com `noopener noreferrer`.
- CSP restritiva e política de referrer no HTML.
- O iframe privado está no Worker, com `sandbox` e política de referrer restritiva.
- Os canais públicos usam uma lista restrita de origens na CSP, `sandbox`, `allow` limitado e link direto de fallback.
- Requisições de API sem credenciais e com política de referrer restritiva.
- Ações dos workflows fixadas por SHA; checkout sem credenciais persistentes; permissões declaradas por workflow/job.

## Limites de headers no GitHub Pages

O GitHub Pages não permite configurar livremente os cabeçalhos de resposta HTTP por arquivos HTML. Uma meta tag não substitui cabeçalhos de resposta e não pode fornecer `frame-ancestors`. Para estes controles, use um CDN/proxy ou uma hospedagem que permita configurar cabeçalhos, por exemplo:

- `Strict-Transport-Security`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options` ou CSP `frame-ancestors`
- `Permissions-Policy`
- `Cross-Origin-Opener-Policy`

O `upgrade-insecure-requests` na CSP orienta o navegador a atualizar sub-recursos para HTTPS, mas não equivale a HSTS.

## Capacidade e escalabilidade

O site é estático e não executa código no servidor por visitante. Isso favorece a distribuição de HTML, CSS e JavaScript pelo GitHub Pages, mas não existe informação suficiente nesta revisão para prometer um número máximo de usuários simultâneos: depende dos limites atuais do Pages, do CDN, do padrão de tráfego e principalmente das cotas dos provedores externos.

Estimativa de chamadas com uma aba aberta, sem contar buscas manuais:

- 2 chamadas de mercado por minuto por visitante (câmbio e cripto);
- 1 chamada de notícias a cada 5 minutos por visitante;
- cerca de **2,2 chamadas externas por minuto por aba ativa** em média.

Assim, 100 abas ativas podem gerar aproximadamente 220 chamadas por minuto; 1.000 abas, aproximadamente 2.200 por minuto, além de picos quando os usuários abrem o site. Esses valores são uma projeção do código, não uma garantia de capacidade dos provedores. O limite prático pode ser muito menor se uma API aplicar cotas ou bloqueio.

Para crescer com segurança:

1. Colocar um edge worker/backend entre o navegador e as APIs.
2. Aplicar cache compartilhado de curta duração para notícias e cotações.
3. Configurar rate limiting e limites de tamanho/tempo no proxy.
4. Monitorar disponibilidade, latência, erros e respostas de limite (`429`) dos provedores.
5. Testar com tráfego controlado e dentro das condições de uso de cada API antes de estimar capacidade.

## Checklist final

- [x] Entradas limitadas e normalizadas.
- [x] Conteúdo externo inserido como texto, sem HTML executável.
- [x] URLs externas validadas como HTTPS.
- [x] CSP e política de referrer no documento.
- [x] Timeout e cancelamento de consultas externas.
- [x] Nenhuma senha ou nome de usuário gravados nos arquivos do site; o endereço da transmissão deve ser configurado como secret no Cloudflare.
- [x] Workflows com permissões mínimas declaradas e Actions fixadas por SHA.
- [x] Verificação de sintaxe JavaScript (`node --check script.js`).
- [ ] Publicar o Worker, vincular `TV_LOGIN_ATTEMPTS` e configurar `TV_USERNAME`, `TV_PASSWORD`, `TV_SESSION_SECRET` e `TV_URL` como secrets no Cloudflare.
- [ ] Configurar a URL `workers.dev` ou domínio próprio/rota `/tv*`, HTTPS e rate limiting quando disponível.
- [ ] Testar autenticação válida/inválida e confirmar que o player não aparece na página pública.
- [ ] Confirmar que os workflows estão executando no GitHub após publicar os arquivos.
- [ ] Ativar/verificar Dependabot alerts e security updates, secret scanning e push protection.
- [ ] Proteger `main` com pull request e checks obrigatórios.
- [ ] Confirmar HTTPS e regras de Actions/Pages nas configurações do repositório.
- [ ] Configurar cabeçalhos HTTP num CDN/proxy, caso sejam necessários.
- [ ] Adicionar cache, rate limiting e monitoramento compartilhados se o uso crescer.

## Pontuação

**78/100 — avaliação técnica indicativa do estado local, não uma certificação.**

A pontuação considera a boa proteção no cliente e nos workflows presentes, mas desconta controles de headers indisponíveis no GitHub Pages puro, dependência de APIs externas e configurações do repositório/deployment que não puderam ser confirmadas. A pontuação pode ser revista após verificar as configurações publicadas e o comportamento em produção.

Para se aproximar de 100: publicar os arquivos, confirmar e exigir os checks de segurança, ativar as proteções do GitHub, colocar um proxy/CDN com headers e cache compartilhado, aplicar rate limiting no backend/edge e monitorar/testar o deployment continuamente.

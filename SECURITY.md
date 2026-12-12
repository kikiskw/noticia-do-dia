# Política de segurança

## Reportar uma vulnerabilidade

Não publique vulnerabilidades em issues públicas. Use a opção **Report a vulnerability**
do GitHub Security Advisories no repositório.

Inclua:

- descrição detalhada do problema;
- passos para reproduzir;
- impacto esperado;
- versão ou commit afetado;
- evidências mínimas necessárias.

Responderemos em até 5 dias úteis. Após a correção, coordenaremos a divulgação
e o crédito ao pesquisador, quando aplicável.

## Controles automatizados

O repositório executa:

- CodeQL para JavaScript;
- revisão de dependências em pull requests;
- OpenSSF Scorecard;
- Dependabot para GitHub Actions;
- deploy do GitHub Pages com permissões mínimas;
- ações fixadas por commit SHA.

## Versões suportadas

O branch `main` é a versão suportada. Outros branches e commits não recebem
correções de segurança.

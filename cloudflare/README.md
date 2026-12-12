# Proteção da página da TV

`tv-worker.js` é um Cloudflare Worker para proteger a rota `/tv` com um formulário de login validado no servidor. Usuário, senha, segredo de sessão e endereço da transmissão são lidos de secrets do Worker; não os coloque no código, no GitHub ou em mensagens. Após o login, o Worker cria um cookie de sessão assinado, `HttpOnly`, `Secure`, `SameSite=Strict`, com validade de 30 minutos. O acesso é bloqueado por 15 minutos após três tentativas incorretas.

## Pré-requisitos

- Conta Cloudflare com Workers habilitado.
- A transmissão deve permitir incorporação em iframe.

É possível publicar o Worker em um endereço `workers.dev`, sem domínio próprio. Também é possível usar uma rota no domínio próprio, se ele estiver configurado na Cloudflare. O endereço gratuito `kikiskw.github.io` sozinho não aplica autenticação. Até publicar o Worker e apontar o link para ele, a página inicial falha fechado.

## Configuração

1. No painel Cloudflare, crie um namespace KV chamado, por exemplo, `TV_LOGIN_ATTEMPTS`.
2. Crie e publique um Worker usando `tv-worker.js`, vinculando o namespace KV como binding `TV_LOGIN_ATTEMPTS`. Ative o endereço `workers.dev` ou associe uma rota no seu domínio.
3. Em **Settings → Variables and Secrets**, crie estes valores como **secrets**:
   - `TV_USERNAME`: usuário exclusivo para o acesso à TV.
   - `TV_PASSWORD`: senha nova, forte e não reutilizada. Configure-a diretamente no painel; não a envie em mensagens ou arquivos.
   - `TV_SESSION_SECRET`: segredo aleatório com pelo menos 32 caracteres para assinar sessões.
   - `TV_URL`: URL completa e autorizada da transmissão. Deve usar HTTPS e terminar em `/22`, sem query ou fragmento.
4. Para domínio próprio, configure a rota `seu-dominio.example/tv*`. Para `workers.dev`, use a URL fornecida pelo Cloudflare.
5. Se usar domínio próprio, ative HTTPS e uma regra adicional de rate limiting para tentativas repetidas em `/tv`.
6. O painel da TV não aparece na página pública. Abra diretamente a URL do Worker, incluindo `/tv`, somente depois de publicar e testar o acesso.
7. Teste o endereço do Worker numa janela privada: deve mostrar o formulário, bloquear após três erros e só mostrar o player após o login.

Não reutilize senha que já foi compartilhada em conversa. Configure um novo segredo diretamente no painel Cloudflare; não o envie aqui.

## Limites

O Worker protege a página do site, não o serviço de transmissão. Uma pessoa autenticada pode copiar o endereço do vídeo das ferramentas do navegador; se a origem permitir acesso público direto, somente o provedor da transmissão pode restringir esse acesso. Proteja também as configurações DNS e o origin do site para evitar caminhos que contornem o Worker. O contador usa o endereço IP informado pela Cloudflare e o KV pode sofrer pequenas condições de corrida; para uma política rigorosa em escala, use Cloudflare Rate Limiting ou Durable Objects.

Esta proteção **não fica ativa** até o Worker, os secrets e a rota/URL estarem configurados. Não publique o site como protegido antes de concluir esses passos.

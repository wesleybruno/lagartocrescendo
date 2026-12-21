# Lagarto Crescendo

Obras e contratos em andamento, verbas que chegaram, pagamentos feitos, presença e leis da Câmara de Lagarto (SE). Dados oficiais, com fonte e data de extração.

Site estático (HTML, CSS e JavaScript, sem dependências). Lê os mesmos dados do Lagarto às Claras: documentos
publicados no Supabase pela coleta automática do repositório `wesleybruno/lagartoasclaras`, com a chave pública
de leitura (`js/config.js`). Este repositório não coleta nada: os dados se atualizam sozinhos quando a coleta roda.

O que muda em relação ao Lagarto às Claras é só o destaque: a vitrine do início e a faixa no alto das páginas da
prefeitura e da Câmara (perfil `crescendo`, em `js/perfil.js`), o nome, as cores (`css/tema.css`) e o rodapé.
Todos os dados continuam disponíveis nas páginas, com as fontes numeradas no fim de cada tela.

## Atualizar o código

Os arquivos `index.html`, `css/style.css`, `js/app.js`, `js/config.js` e `fonts/` são gerados a partir do
Lagarto às Claras. Para trazer as mudanças de lá:

    python3 scripts/gera_versoes.py crescendo ../lagartocrescendo   # rodado dentro de lagartoasclaras

## Publicar

Na Vercel: Add New → Project → importe este repositório, Framework Preset "Other", sem comando de build,
diretório raiz `/`. Cada push na branch main publica de novo.

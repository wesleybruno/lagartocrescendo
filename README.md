# Lagarto Crescendo

Obras e contratos em andamento, verbas que chegaram, pagamentos feitos, presença e leis da Câmara de Lagarto (SE). Dados oficiais, com fonte e data de extração.

Site estático (HTML, CSS e JavaScript, sem dependências). Lê os mesmos dados do Lagarto às Claras: documentos
publicados no Supabase pela coleta automática do repositório `wesleybruno/lagartoasclaras`, com a chave pública
de leitura (`js/config.js`). Este repositório não coleta nada: os dados se atualizam sozinhos quando a coleta roda.

O que muda em relação ao Lagarto às Claras é o destaque e a identidade: a capa do início, a faixa no alto das
páginas, a ordem do menu (perfil `crescendo`, em `js/perfil.js`), o nome, o visual (`css/tema.css`) e o rodapé.
O que não é destaque não foi removido: fica recolhido em "Outros dados desta página" e nas páginas do menu
"Outros dados". Todos os dados continuam disponíveis, com as fontes numeradas no fim de cada tela.

## Atualizar o código

Os arquivos `index.html`, `css/style.css`, `js/app.js`, `js/config.js`, `css/tema.css` e `fonts/` são gerados a partir do
Lagarto às Claras. Para trazer as mudanças de lá:

    python3 scripts/gera_versoes.py crescendo ../lagartocrescendo   # rodado dentro de lagartoasclaras

## Publicar

Na Vercel: Add New → Project → importe este repositório, Framework Preset "Other", sem comando de build,
diretório raiz `/`. Cada push na branch main publica de novo.

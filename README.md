# TKM Print Studio
**Estúdio de etiquetas térmicas — edição de portfólio 1.1**

Aplicação local para organizar etiquetas ZPL, simplificar a operação e demonstrar o monitoramento de duas impressoras Zebra ZT230.

## Interface

![Catálogo de modelos fictícios](docs/catalogo.png)

![Prévia e preparação de uma etiqueta fictícia](docs/etiqueta.png)

## Funcionalidades
- Modo Operador com catálogo visual, campos, favoritos, quantidade e prévia de etiqueta.
- Geração/validação de ZPL, código de barras, sequência e perfis de mídia.
- Modo Técnico com sessão protegida; a senha é definida localmente no primeiro acesso.
- Controlador com vínculo por identidade de dispositivo, verificação de fila vazia e restauração de perfil.
- Monitor de filas e estados separados por impressora, com cancelamento e recuperação explícitos.
- Interface React/TypeScript, Tailwind CSS e ponte Python local.

## Experimente
Requisitos: Node.js 22 ou superior, npm e Python 3.10+. No terminal:

```sh
npm ci
npm test
npm run build
npm run demo
```

Abra http://127.0.0.1:14180. Escolha um modelo fictício, informe seus campos, confirme o rolo e acompanhe a fila simulada. O primeiro acesso ao modo técnico solicita a criação de sua própria senha.

## Arquitetura
```mermaid
flowchart LR
  UI[React: Operador / Técnico] --> API[HTTP local: Python]
  API --> Controller[Controlador de filas e perfis]
  Controller --> P[Impressora P simulada]
  Controller --> G[Impressora G simulada]
  Controller --> State[Estado local]
```

O controlador e a camada de transporte USB demonstram a arquitetura desenvolvida para o equipamento real. A distribuição pública desativa execução física e não inclui o instalador corporativo.

## Validação da edição pública

- Build de produção concluído e 44 testes de TypeScript aprovados.
- 14 testes Python do controlador aprovados (execute `python scripts/test_dual_printers.py`).
- Teste de navegador: catálogo, prévia e envio de duas etiquetas simuladas; dois dispositivos simulados reconhecidos.
- Execução com `--real-printer` recusada pela edição pública.

## Privacidade e escopo
Esta edição é independente da instalação original: catálogo, campos e dados são fictícios. Não contém senhas, históricos, serial de equipamentos reais, imagens de terceiros ou configurações internas. A validação de duas impressoras físicas simultâneas e alteração efetiva do PIN no visor ainda está pendente. A demonstração não representa um teste físico.

Projeto independente de Douglas Freitas. Zebra e ZT230 são marcas de seus respectivos titulares; sem afiliação.

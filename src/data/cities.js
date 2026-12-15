/**
 * Bacias e pontos históricos de monitoramento de alagamentos nas 5 capitais de referência.
 * Usado como fallback quando o usuário escolhe uma cidade manualmente ou está a até 55 km dela.
 */
export const CITIES = {
  sp: {
    name: 'São Paulo, SP',
    basin: 'Bacia do Alto Tietê',
    lat: -23.5505,
    lon: -46.6333,
    zoom: 12,
    zones: [
      {
        id: 'sp-marginal-tiete',
        name: 'Marginal Tietê · Ponte das Bandeiras',
        bairro: 'Bom Retiro / Santana',
        lat: -23.5162,
        lon: -46.6289,
        radiusM: 460,
        bias: 1.3,
        route: 'Evite a pista local da Marginal Tietê; utilize a Av. Braz Leme ou Av. do Estado elevada.'
      },
      {
        id: 'sp-anhangabau',
        name: 'Av. 23 de Maio · Vale do Anhangabaú',
        bairro: 'Centro Histórico',
        lat: -23.5475,
        lon: -46.6368,
        radiusM: 400,
        bias: 1.15,
        route: 'Prefira a Ligação Leste-Oeste em trechos elevados ou rotas pela Av. Paulista.'
      },
      {
        id: 'sp-vila-olimpia',
        name: 'Av. dos Bandeirantes · Córrego Traição',
        bairro: 'Vila Olímpia / Moema',
        lat: -23.5998,
        lon: -46.6805,
        radiusM: 420,
        bias: 1.2,
        route: 'Desvie pela Av. Ibirapuera ou Av. Santo Amaro em trechos mais altos.'
      },
      {
        id: 'sp-mooca-estado',
        name: 'Av. do Estado · Rio Tamanduateí',
        bairro: 'Mooca / Cambuci',
        lat: -23.5567,
        lon: -46.6143,
        radiusM: 440,
        bias: 1.25,
        route: 'Evite o leito do Tamanduateí; utilize a Rua da Mooca ou Av. Paes de Barros.'
      }
    ]
  },
  poa: {
    name: 'Porto Alegre, RS',
    basin: 'Bacia do Lago Guaíba',
    lat: -30.0346,
    lon: -51.2177,
    zoom: 12,
    zones: [
      {
        id: 'poa-centro-maua',
        name: 'Av. Mauá · Cais do Porto',
        bairro: 'Centro Histórico',
        lat: -30.0258,
        lon: -51.2286,
        radiusM: 480,
        bias: 1.35,
        route: 'Evite a área próxima ao Cais Mauá; utilize a Av. Independência em cotas mais elevadas.'
      },
      {
        id: 'poa-cidade-baixa',
        name: 'Av. Aureliano de Figueiredo Pinto',
        bairro: 'Cidade Baixa / Praia de Belas',
        lat: -30.0448,
        lon: -51.2264,
        radiusM: 430,
        bias: 1.25,
        route: 'Prefira o corredor da Av. Ipiranga no sentido leste ou ruas internas mais altas.'
      },
      {
        id: 'poa-farrapos',
        name: 'Av. Farrapos · Estação São Pedro',
        bairro: 'Floresta / Navegantes',
        lat: -30.0085,
        lon: -51.2044,
        radiusM: 450,
        bias: 1.3,
        route: 'Desvie pela Av. Cristóvão Colombo ou Av. Benjamin Constant.'
      },
      {
        id: 'poa-sarandi',
        name: 'Av. Assis Brasil · Arroio Sarandi',
        bairro: 'Sarandi',
        lat: -29.9927,
        lon: -51.1286,
        radiusM: 460,
        bias: 1.25,
        route: 'Evite áreas baixas junto ao dique; busque vias elevadas na Av. Sertório.'
      }
    ]
  },
  rj: {
    name: 'Rio de Janeiro, RJ',
    basin: 'Bacia da Baía de Guanabara',
    lat: -22.9068,
    lon: -43.1729,
    zoom: 12,
    zones: [
      {
        id: 'rj-praca-bandeira',
        name: 'Praça da Bandeira · Rio Joana',
        bairro: 'Praça da Bandeira',
        lat: -22.9122,
        lon: -43.2145,
        radiusM: 460,
        bias: 1.35,
        route: 'Evite a Praça da Bandeira; utilize o Elevado Paulo de Frontin ou Túnel Rebouças.'
      },
      {
        id: 'rj-jardim-botanico',
        name: 'Rua Jardim Botânico · Lagoa',
        bairro: 'Jardim Botânico',
        lat: -22.9668,
        lon: -43.2248,
        radiusM: 400,
        bias: 1.15,
        route: 'Prefira a Av. Epitácio Pessoa pela margem oeste ou aguarde o escoamento.'
      },
      {
        id: 'rj-av-brasil-iraja',
        name: 'Av. Brasil · Trecho Irajá / Acari',
        bairro: 'Irajá / Acari',
        lat: -22.8266,
        lon: -43.3324,
        radiusM: 470,
        bias: 1.3,
        route: 'Utilize a Linha Vermelha ou Linha Amarela quando liberadas pela CET-Rio.'
      },
      {
        id: 'rj-catete-flamengo',
        name: 'Rua do Catete · Largo do Machado',
        bairro: 'Catete / Flamengo',
        lat: -22.9311,
        lon: -43.1786,
        radiusM: 380,
        bias: 1.1,
        route: 'Desvie pelo Aterro do Flamengo ou ruas paralelas em cota mais alta.'
      }
    ]
  },
  rec: {
    name: 'Recife, PE',
    basin: 'Bacia do Rio Capibaribe',
    lat: -8.0476,
    lon: -34.877,
    zoom: 12,
    zones: [
      {
        id: 'rec-mascarenhas',
        name: 'Av. Mascarenhas de Morais',
        bairro: 'Imbiribeira',
        lat: -8.1052,
        lon: -34.9125,
        radiusM: 460,
        bias: 1.3,
        route: 'Evite a Imbiribeira em maré alta + chuva; prefira a Via Mangue.'
      },
      {
        id: 'rec-recife-antigo',
        name: 'Av. Agamenon Magalhães · Derby',
        bairro: 'Derby / Boa Vista',
        lat: -8.0558,
        lon: -34.8973,
        radiusM: 420,
        bias: 1.2,
        route: 'Utilize a Av. Rosa e Silva ou Av. Rui Barbosa como alternativa.'
      },
      {
        id: 'rec-dois-irmaos',
        name: 'BR-101 · Trecho Dois Irmãos / Caxangá',
        bairro: 'Caxangá / Iputinga',
        lat: -8.0279,
        lon: -34.9488,
        radiusM: 440,
        bias: 1.25,
        route: 'Evite a várzea do Capibaribe; use o eixo da Av. Norte em trechos elevados.'
      },
      {
        id: 'rec-boa-viagem',
        name: 'Av. Domingos Ferreira · Canal de Setúbal',
        bairro: 'Boa Viagem',
        lat: -8.1286,
        lon: -34.9012,
        radiusM: 400,
        bias: 1.15,
        route: 'Prefira a Av. Boa Viagem junto à orla ou aguarde a redução da maré.'
      }
    ]
  },
  bh: {
    name: 'Belo Horizonte, MG',
    basin: 'Bacia do Ribeirão Arrudas',
    lat: -19.9167,
    lon: -43.9345,
    zoom: 12,
    zones: [
      {
        id: 'bh-teresa-cristina',
        name: 'Av. Teresa Cristina · Ribeirão Arrudas',
        bairro: 'Prado / Calafate',
        lat: -19.9219,
        lon: -43.9639,
        radiusM: 470,
        bias: 1.35,
        route: 'Evite a Av. Teresa Cristina durante chuva forte; utilize a Av. Amazonas ou Av. do Contorno.'
      },
      {
        id: 'bh-vilarinho',
        name: 'Av. Vilarinho · Córrego Vilarinho',
        bairro: 'Venda Nova',
        lat: -19.8147,
        lon: -43.9598,
        radiusM: 460,
        bias: 1.35,
        route: 'Desvie pela Av. Padre Pedro Pinto ou Av. Cristiano Machado em cota elevada.'
      },
      {
        id: 'bh-silva-lobo',
        name: 'Av. Silva Lobo · Córrego Cercadinho',
        bairro: 'Nova Granada / Grajaú',
        lat: -19.9415,
        lon: -43.9672,
        radiusM: 400,
        bias: 1.2,
        route: 'Utilize a Av. Barão Homem de Melo ou Rua Platina como rota segura.'
      },
      {
        id: 'bh-cristiano-machado',
        name: 'Av. Cristiano Machado · Córrego Onça',
        bairro: 'São Gabriel / Pampulha',
        lat: -19.8634,
        lon: -43.9278,
        radiusM: 430,
        bias: 1.25,
        route: 'Evite o entorno do Ribeirão do Onça; use o Anel Rodoviário se liberado.'
      }
    ]
  }
};

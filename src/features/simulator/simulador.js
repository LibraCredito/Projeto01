// Simulador de crédito com garantia de imóvel (PRICE e SAC).
// Porte fiel de api/app.py: mesmas entradas, mesmos arredondamentos e mesmos resultados.
//
// Uso:
//   import { simular, SimulacaoErro } from './simulador.js';
//   const resultado = simular({ vlr_imovel: 500000, valor_solicitado: 150000, juros: 1.19,
//                               numero_parcelas: 180, carencia: 0, amortizacao: 'PRICE' });

// Tabela de custas de cartório: [de, até, custas]
const TABELA_CARTORIO = [
    [0.01, 2306, 260.39],
    [2306.01, 5761, 417.83],
    [5761.01, 9603, 749.59],
    [9603.01, 19210, 1112.17],
    [19210.01, 38420, 1352.14],
    [38420.01, 115260, 1507.90],
    [115260.01, 192100, 1924.63],
    [192100.01, 230520, 2340.51],
    [230520.01, 268940, 2548.04],
    [268940.01, 307360, 2756.74],
    [307360.01, 345780, 2906.16],
    [345780.01, 384200, 2981.91],
    [384200.01, 768400, 3324.85],
    [768400.01, 1152600, 3893.73],
    [1152600.01, 1536800, 4482.62],
    [1536800.01, 1921000, 5071.57],
    [1921000.01, 2305200, 5376.06],
    [2305200.01, 3842000, 6898.44],
    [3842000.01, 5763000, 9638.72],
    [5763000.01, 7684000, 12683.48],
    [7684000.01, 9605000, 15728.24],
    [9605000.01, 11526000, 18773.00],
    [11526000.01, 13447000, 21817.76],
    [13447000.01, 15368000, 24862.51],
    [15368000.01, 17289000, 27907.28],
    [17289000.01, 19210000, 30952.04],
    [19210000.01, 23052000, 35519.18],
    [23052000.01, 26894000, 41608.70],
    [26894000.01, 30736000, 47698.24],
    [30736000.01, 34578000, 53787.77],
    [34578000.01, 38420000, 59877.30],
    [38420000.01, 42262000, 65966.81],
    [42262000.01, 46104000, 72056.34],
    [46104000.01, 49946000, 78145.85],
    [49946000.01, 53788000, 84235.38],
    [53788000.01, 57630000, 90324.90],
    [57630000.01, 65314000, 99459.19],
    [65314000.01, 72998000, 111638.23],
    [72998000.01, 80682000, 123817.29],
    [80682000.01, 88366000, 135996.33],
    [88366000.01, 96050000, 148175.38],
    [96050000.01, 103734000, 160354.41],
    [103734000.01, 111418000, 172533.47],
    [111418000.01, 119102000, 184712.51],
    [119102000.01, 126786000, 196891.55],
    [126786000.01, 134470000, 209070.61],
    [134470000.01, 142154000, 221249.65],
    [142154000.01, 999999999, 234138.12],
  ];
  
  const PADROES = {
    Tarifa_administracao: 40.0,
    Taxa_prestamista: 0.00035,
    Taxa_IOF_AD_PF: 0.0038,
    Taxa_IOF_DI_PF: 0.000082,
    Taxa_estruturacao: 0.06,
    Taxa_Seguro_DFI: 0.00014,
    Tarifa_de_Engenharia: 480,
    Tarifa_de_analise_juridica: 100,
    Valor_fixo_custas_cartorio: 295.9,
    Qtd_certificados: 1,
    Valor_unit_certificados: 82.3,
    Qtd_antifraude: 1,
    Valor_unit_antifraude: 90.0,
    Qtd_assinaturas: 1,
    Valor_unit_assinaturas: 3.9,
    Custo_carencia: 0.0,
  };
  
  export class SimulacaoErro extends Error {
    constructor(message, status = 400) {
      super(message);
      this.name = 'SimulacaoErro';
      this.status = status;
    }
  }
  
  // ============================================================
  //  Arredondamentos
  // ============================================================
  
  // Separa o double em mantissa e expoente exatos: |x| = m * 2^e
  function decomporDouble(x) {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, x);
    const alto = view.getUint32(0);
    const baixo = view.getUint32(4);
    const expoenteBits = (alto >>> 20) & 0x7ff;
    let m = (BigInt(alto & 0xfffff) << 32n) | BigInt(baixo);
    let e;
    if (expoenteBits === 0) {
      e = -1074;
    } else {
      m |= 1n << 52n;
      e = expoenteBits - 1075;
    }
    return { negativo: alto >>> 31 === 1, m, e };
  }
  
  // Equivalente ao f'{x:.Nf}' do Python: arredonda o valor binário exato, empate vai para o par.
  function formatarPython(x, casas) {
    if (!Number.isFinite(x)) return String(x);
    const { negativo, m, e } = decomporDouble(x);
    const escala = 10n ** BigInt(casas);
    let q;
    if (e >= 0) {
      q = (m << BigInt(e)) * escala;
    } else {
      const numerador = m * escala;
      const denominador = 1n << BigInt(-e);
      q = numerador / denominador;
      const dobroResto = 2n * (numerador - q * denominador);
      if (dobroResto > denominador || (dobroResto === denominador && (q & 1n) === 1n)) q += 1n;
    }
    let texto = q.toString().padStart(casas + 1, '0');
    if (casas > 0) texto = `${texto.slice(0, -casas)}.${texto.slice(-casas)}`;
    return (negativo ? '-' : '') + texto;
  }
  
  // Equivalente ao round(x, casas) do Python.
  function arredondar(x, casas) {
    return Number(formatarPython(x, casas));
  }
  
  // Equivalente ao round() sobre um numpy.float64: multiplica, arredonda (empate para o par) e divide.
  // No Python, tudo o que deriva do pgto (numpy_financial) é numpy.float64 e cai nesta regra.
  function arredondarNumpy(x, casas) {
    const fator = 10 ** casas;
    const y = x * fator;
    const piso = Math.floor(y);
    const fracao = y - piso;
    let inteiro;
    if (fracao < 0.5) inteiro = piso;
    else if (fracao > 0.5) inteiro = piso + 1;
    else inteiro = piso % 2 === 0 ? piso : piso + 1;
    return inteiro / fator;
  }
  
  function arredondarTipo(x, casas, numpy) {
    return numpy ? arredondarNumpy(x, casas) : arredondar(x, casas);
  }
  
  // Equivalente ao ARRED do Excel (Decimal(str(x)).quantize com ROUND_HALF_UP no Python).
  function arredondarExcel(valor, casas = 2) {
    const texto = String(valor);
    const negativo = texto.startsWith('-');
    const [mantissa, expoenteTexto] = (negativo ? texto.slice(1) : texto).split('e');
    const [parteInteira, parteDecimal = ''] = mantissa.split('.');
    const digitos = BigInt(parteInteira + parteDecimal);
    const deslocamento = (expoenteTexto ? parseInt(expoenteTexto, 10) : 0) - parteDecimal.length + casas;
    let q;
    if (deslocamento >= 0) {
      q = digitos * 10n ** BigInt(deslocamento);
    } else {
      const divisor = 10n ** BigInt(-deslocamento);
      q = digitos / divisor;
      if (2n * (digitos - q * divisor) >= divisor) q += 1n;
    }
    return Number(`${negativo ? '-' : ''}${q}e-${casas}`);
  }
  
  function truncar(valor, casas) {
    const fator = 10 ** casas;
    return Math.trunc(valor * fator) / fator;
  }
  
  // ============================================================
  //  Conversão das entradas (mesmas regras do float()/int() do Python)
  // ============================================================
  
  function paraFloat(valor) {
    if (typeof valor === 'number') return valor;
    if (typeof valor === 'boolean') return valor ? 1 : 0;
    if (typeof valor === 'string' && valor.trim() !== '') {
      const numero = Number(valor.trim());
      if (!Number.isNaN(numero)) return numero;
    }
    throw new TypeError(`Valor numérico inválido: ${valor}`);
  }
  
  function paraInt(valor) {
    if (typeof valor === 'number' && Number.isFinite(valor)) return Math.trunc(valor);
    if (typeof valor === 'boolean') return valor ? 1 : 0;
    if (typeof valor === 'string' && /^\s*[+-]?\d+\s*$/.test(valor)) return parseInt(valor, 10);
    throw new TypeError(`Valor inteiro inválido: ${valor}`);
  }
  
  // ============================================================
  //  Datas (EDATE da planilha)
  // ============================================================
  
  function hojeUTC() {
    const agora = new Date();
    return new Date(Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate()));
  }
  
  function criarDataValida(ano, mes, dia) {
    const data = new Date(Date.UTC(ano, mes - 1, dia));
    if (ano < 1 || data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) {
      return null;
    }
    return data;
  }
  
  function lerDataContrato(valor) {
    if (!valor) return hojeUTC();
    if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
      return new Date(Date.UTC(valor.getFullYear(), valor.getMonth(), valor.getDate()));
    }
    const texto = String(valor).trim();
    let partes = texto.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (partes) return criarDataValida(+partes[1], +partes[2], +partes[3]) || hojeUTC();
    partes = texto.match(/^\s*(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)\s*$/);
    if (partes) return criarDataValida(+partes[3], +partes[2], +partes[1]) || hojeUTC();
    return hojeUTC();
  }
  
  function somarMeses(data, meses) {
    const total = data.getUTCMonth() + meses;
    const ano = data.getUTCFullYear() + Math.floor(total / 12);
    const mes = ((total % 12) + 12) % 12;
    const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    return new Date(Date.UTC(ano, mes, Math.min(data.getUTCDate(), ultimoDia)));
  }
  
  // ============================================================
  //  Simulador
  // ============================================================
  
  class Simulador {
    constructor(config, juros) {
      const ler = (chave) => (config[chave] === undefined ? PADROES[chave] : paraFloat(config[chave]));
  
      this.tarifaAdministracao = ler('Tarifa_administracao');
      this.taxaPrestamista = ler('Taxa_prestamista');
      this.taxaIofAdPf = ler('Taxa_IOF_AD_PF');
      this.taxaIofDiPf = ler('Taxa_IOF_DI_PF');
      this.taxaJuros = juros / 100;
      this.taxaEstruturacao = ler('Taxa_estruturacao');
      this.taxaSeguroDfi = ler('Taxa_Seguro_DFI');
      this.tarifaEngenharia = ler('Tarifa_de_Engenharia');
      this.tarifaAnaliseJuridica = ler('Tarifa_de_analise_juridica');
      this.valorFixoCustas = ler('Valor_fixo_custas_cartorio');
      this.qtdCertificados = ler('Qtd_certificados');
      this.valorUnitCertificados = ler('Valor_unit_certificados');
      this.qtdAntifraude = ler('Qtd_antifraude');
      this.valorUnitAntifraude = ler('Valor_unit_antifraude');
      this.qtdAssinaturas = ler('Qtd_assinaturas');
      this.valorUnitAssinaturas = ler('Valor_unit_assinaturas');
      this.custoCarencia = ler('Custo_carencia');
  
      this.dataBaseIof = lerDataContrato(config.data_contrato ?? config.dt_contrato);
      this.cacheDias = [];
    }
  
    // Dias entre a data do contrato e o vencimento da parcela, limitado a 365.
    diasParcela(parcela) {
      if (this.cacheDias[parcela] === undefined) {
        const dias = Math.round((somarMeses(this.dataBaseIof, parcela) - this.dataBaseIof) / 86400000);
        this.cacheDias[parcela] = dias > 365 ? 365 : dias;
      }
      return this.cacheDias[parcela];
    }
  
    // Funções básicas
  
    // O parâmetro numpy indica se, no Python, o valor de entrada já é numpy.float64.
  
    pgto(valorFinanciado, juros, parcelas) {
      const temp = (1 + juros) ** parcelas;
      const fator = juros === 0 ? parcelas : (temp - 1) / juros;
      return arredondarNumpy((valorFinanciado * temp) / fator, 4);
    }
  
    calculandoJuros(saldo, juros, numpy = false) {
      return arredondarTipo(saldo * juros, 4, numpy);
    }
  
    subtraindoTotal(amortizacao, saldo, numpy = false) {
      return arredondarTipo(saldo - amortizacao, 4, numpy);
    }
  
    seguroPrestamista(saldo, numpy = false) {
      return arredondarTipo(saldo * this.taxaPrestamista, 4, numpy);
    }
  
    calculandoJurosCarencia(saldo, juros, carencia) {
      for (let i = 0; i < carencia; i++) saldo += saldo * juros;
      return saldo;
    }
  
    linha(parcela, saldoDevedor, juros, amortizacao, parcelaNormal, segurosTaxa, parcelaFinal) {
      return {
        parcela,
        saldo_devedor: saldoDevedor,
        juros,
        amortizacao,
        parcela_normal: parcelaNormal,
        seguros_taxa: segurosTaxa,
        parcela_final: parcelaFinal,
      };
    }
  
    consultarCartorio(valor, primeiraFaixa) {
      let encontrado = 0;
      for (const [minimo, maximo, custas] of TABELA_CARTORIO) {
        if (valor > minimo && valor < maximo) {
          encontrado = custas;
          if (primeiraFaixa) break;
        }
      }
      return encontrado;
    }
  
    // ============================================================
    //  Financiamento (custas da operação)
    // ============================================================
  
    calculandoFinanciamento(valorImovel, valorSolicitado, iof, mip = 0) {
      const engenharia = this.tarifaEngenharia;
      const juridica = this.tarifaAnaliseJuridica;
      const estruturacao = this.taxaEstruturacao * valorSolicitado;
      const dfi = this.taxaSeguroDfi * valorImovel;
      const certificados = this.qtdCertificados * this.valorUnitCertificados;
      const antifraude = this.qtdAntifraude * this.valorUnitAntifraude;
      const assinaturas = this.qtdAssinaturas * this.valorUnitAssinaturas;
      const custoCarencia = this.custoCarencia;
      let diferenca = 0;
  
      const valorAntesCartorio =
        iof + engenharia + juridica + estruturacao + certificados + antifraude + assinaturas +
        custoCarencia + valorSolicitado + dfi + mip;
      const consultadoAntes = this.consultarCartorio(valorAntesCartorio, true);
      const cartorio = this.valorFixoCustas + 1.11 * consultadoAntes;
  
      let valorFinanciado =
        iof + engenharia + juridica + estruturacao + cartorio + certificados + antifraude +
        assinaturas + custoCarencia + valorSolicitado + dfi + mip;
      const consultadoDepois = this.consultarCartorio(valorFinanciado, true);
  
      if (consultadoAntes !== consultadoDepois && consultadoDepois !== 0) {
        diferenca = consultadoDepois - consultadoAntes;
        valorFinanciado = valorFinanciado + diferenca;
      }
  
      const custasOperacao =
        engenharia + juridica + estruturacao + cartorio + certificados + antifraude + assinaturas +
        custoCarencia + dfi + mip;
  
      return {
        valor_financiado_final: arredondar(valorFinanciado, 4),
        custas_operacao: arredondar(custasOperacao, 4),
        custas_segmentado: {
          iof: arredondar(iof, 4),
          fee_da_libra: arredondar(estruturacao, 4),
          avaliacao_imovel: arredondar(engenharia, 4),
          certidoes_juridica: arredondar(juridica, 4),
          certificados: arredondar(certificados, 4),
          antifraude: arredondar(antifraude, 4),
          cartorio_previsto: arredondar(cartorio, 4),
          assinaturas: arredondar(assinaturas, 4),
          custo_carencia: arredondar(custoCarencia, 4),
          diferenca_faixa_cartorio: arredondar(diferenca, 4),
          seguro_dfi: arredondar(dfi, 4),
          mip: arredondar(mip, 2),
        },
      };
    }
  
    custasCarencia(carencia, valorVariado, valorFinanciado, juros, dfi) {
      let custas = 0;
  
      if (carencia === 3 || carencia === 2) {
        for (let i = 0; i < carencia; i++) {
          const prestamista = arredondarExcel(this.seguroPrestamista(valorVariado), 2);
          valorVariado = valorFinanciado + valorFinanciado * juros;
          custas += prestamista + this.tarifaAdministracao + dfi;
          valorFinanciado = valorFinanciado + prestamista + dfi + this.tarifaAdministracao;
        }
      }
  
      if (carencia === 1) {
        const prestamista = arredondarExcel(this.seguroPrestamista(valorFinanciado), 2);
        custas = prestamista + this.tarifaAdministracao + dfi;
      }
  
      return custas;
    }
  
    calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, iof, carencia, juros, comCarencia, mip = 0) {
      const dfi = valorImovel * this.taxaSeguroDfi;
      const engenharia = this.tarifaEngenharia;
      const juridica = this.tarifaAnaliseJuridica;
      const estruturacao = this.taxaEstruturacao * valorSolicitado;
      const certificados = this.qtdCertificados * this.valorUnitCertificados;
      const antifraude = this.qtdAntifraude * this.valorUnitAntifraude;
      const assinaturas = this.qtdAssinaturas * this.valorUnitAssinaturas;
      const custoCarencia = this.custoCarencia;
      let custasCarencia = 0;
      let diferenca = 0;
  
      const valorAntesCartorio =
        iof + engenharia + juridica + estruturacao + certificados + antifraude + assinaturas +
        custoCarencia + valorSolicitado + mip + dfi;
      const consultadoAntes = this.consultarCartorio(valorAntesCartorio, false);
      const cartorio = this.valorFixoCustas + 1.11 * consultadoAntes;
  
      const valorBase =
        iof + engenharia + juridica + estruturacao + cartorio + certificados + antifraude +
        assinaturas + custoCarencia + valorSolicitado + mip + dfi;
      let valorFinanciado = valorBase;
  
      if (comCarencia) {
        for (let i = 0; i < 4; i++) {
          const valorIteracao = valorBase + custasCarencia;
          custasCarencia = this.custasCarencia(carencia, valorIteracao, valorIteracao, juros, dfi);
        }
        valorFinanciado = valorBase + custasCarencia;
      }
  
      const consultadoDepois = this.consultarCartorio(valorBase, false);
      if (consultadoAntes !== consultadoDepois && consultadoDepois !== 0) {
        diferenca = consultadoDepois - consultadoAntes;
        valorFinanciado = valorFinanciado + diferenca;
      }
      valorFinanciado = arredondar(valorFinanciado, 4);
  
      const custasOperacao =
        engenharia + juridica + estruturacao + cartorio + certificados + antifraude + assinaturas +
        custoCarencia + mip + custasCarencia + dfi;
  
      return {
        valor_financiado: valorFinanciado,
        custas_carencia: custasCarencia,
        valor_total: valorFinanciado,
        custas_operacao: custasOperacao,
        custas_segmentado: {
          iof: arredondar(iof, 4),
          fee_da_libra: arredondar(estruturacao, 4),
          avaliacao_imovel: arredondar(engenharia, 4),
          certidoes_juridica: arredondar(juridica, 4),
          certificados: arredondar(certificados, 4),
          antifraude: arredondar(antifraude, 4),
          cartorio_previsto: arredondar(cartorio, 4),
          assinaturas: arredondar(assinaturas, 4),
          diferenca_faixa_cartorio: arredondar(diferenca, 4),
          custo_carencia: arredondar(custasCarencia, 4),
          seguro_dfi: arredondar(dfi, 2),
          mip: arredondar(mip, 2),
        },
      };
    }
  
    // ============================================================
    //  IOF
    // ============================================================
  
    // IOF do PRICE sem carência.
    iofPrice(valor, juros, numParcelas) {
      const pgto = this.pgto(valor, juros, numParcelas);
      let saldo = valor;
      let saldoNumpy = false;
      let iofDiario = 0;
  
      for (let parcela = 1; parcela <= numParcelas; parcela++) {
        const jurosCalculado = this.calculandoJuros(saldo, juros, saldoNumpy);
        const amortizacao = pgto - jurosCalculado;
        saldo = this.subtraindoTotal(amortizacao, saldo, true);
        saldoNumpy = true;
        iofDiario += truncar(this.diasParcela(parcela) * amortizacao * this.taxaIofDiPf, 2);
      }
  
      return iofDiario + this.taxaIofAdPf * valor;
    }
  
    // IOF do PRICE com carência, já com o gross-up do IOF financiado.
    iofPriceCarencia(valor, juros, numParcelas, carencia) {
      const pgto = this.pgto(valor * (1 + juros) ** carencia, juros, numParcelas);
      const total = numParcelas + carencia;
      let saldo = valor;
      let saldoNumpy = false;
      let iofDiario = 0;
  
      for (let parcela = 1; parcela <= total; parcela++) {
        const jurosCalculado = this.calculandoJuros(saldo, juros, saldoNumpy);
        let amortizacao = 0;
        if (parcela <= carencia) {
          saldo += jurosCalculado;
        } else {
          amortizacao = pgto - jurosCalculado;
          saldo = saldo - amortizacao;
          saldoNumpy = true;
        }
        iofDiario += truncar(this.diasParcela(parcela) * amortizacao * this.taxaIofDiPf, 2);
      }
  
      const coeficiente = (iofDiario + this.taxaIofAdPf * valor) / valor;
      return (valor / (1 - coeficiente)) * coeficiente;
    }
  
    // IOF da SAC (com ou sem carência), já com o gross-up do IOF financiado.
    iofSac(valor, juros, numParcelas, carencia) {
      const amortizacao = (valor * (1 + juros) ** carencia) / numParcelas;
      const total = numParcelas + carencia;
      let iofDiario = 0;
  
      for (let parcela = 1; parcela <= total; parcela++) {
        const amortizacaoParcela = parcela <= carencia ? 0 : amortizacao;
        iofDiario += this.diasParcela(parcela) * amortizacaoParcela * this.taxaIofDiPf;
      }
  
      const coeficiente = (iofDiario + this.taxaIofAdPf * valor) / valor;
      const iofFinal = (valor / (1 - coeficiente)) * coeficiente;
      return truncar(arredondarExcel(iofFinal, 2), 2);
    }
  
    // ============================================================
    //  PRICE
    // ============================================================
  
    emprestimoPrice(valorImovel, valorSolicitado, juros, numParcelas, carencia) {
      const dfi = valorImovel * this.taxaSeguroDfi;
      const linhas = [];
      let mip = 0;
      let iofFinal;
      let custasOperacao;
      let informacoes;
  
      if (carencia === 0) {
        informacoes = this.calculandoFinanciamento(valorImovel, valorSolicitado, 0, mip);
        const valorFinanciado = informacoes.valor_financiado_final;
  
        const x1 = this.iofPrice(valorFinanciado, juros, numParcelas);
        const x2 = this.iofPrice(x1, juros, numParcelas);
        const x3 = this.iofPrice(x2, juros, numParcelas);
        const x4 = this.iofPrice(x3, juros, numParcelas);
        const x5 = this.iofPrice(x4, juros, numParcelas);
        iofFinal = this.iofPrice(valorFinanciado + (x1 + x2 + x3 + x4 + x5), juros, numParcelas);
  
        for (let i = 0; i < 4; i++) {
          informacoes = this.calculandoFinanciamento(valorImovel, valorSolicitado, iofFinal, mip);
          mip = arredondarExcel(informacoes.valor_financiado_final * this.taxaPrestamista, 2);
        }
  
        informacoes = this.calculandoFinanciamento(valorImovel, valorSolicitado, iofFinal, mip);
        const iofNovamente = this.iofPrice(informacoes.valor_financiado_final, juros, numParcelas);
        informacoes = this.calculandoFinanciamento(valorImovel, valorSolicitado, iofNovamente, mip);
        custasOperacao = informacoes.custas_operacao;
  
        let saldo = informacoes.valor_financiado_final;
        let saldoNumpy = false;
        const pgto = this.pgto(saldo, juros, numParcelas);
  
        for (let parcela = 0; parcela <= numParcelas; parcela++) {
          if (parcela === 0) {
            linhas.push(this.linha(0, arredondar(saldo, 2), 0, 0, 0, 0, 0));
            continue;
          }
          const jurosCliente = this.calculandoJuros(saldo, juros, saldoNumpy);
          const amortizacao = pgto - jurosCliente;
          const novoSaldo = this.subtraindoTotal(amortizacao, saldo, true);
          const prestamista = this.seguroPrestamista(saldo, saldoNumpy);
          const parcelaFinal = prestamista + this.tarifaAdministracao + dfi + pgto;
          const taxas = prestamista + this.tarifaAdministracao + dfi;
  
          linhas.push(this.linha(
            parcela, arredondarTipo(saldo, 2, saldoNumpy), arredondarTipo(jurosCliente, 2, saldoNumpy),
            arredondarNumpy(amortizacao, 2), arredondarNumpy(pgto, 2), arredondarTipo(taxas, 2, saldoNumpy),
            arredondarNumpy(parcelaFinal, 2),
          ));
          saldo = novoSaldo;
          saldoNumpy = true;
        }
      } else {
        informacoes = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, 0, carencia, juros, false, mip);
        let saldoInicial = informacoes.valor_financiado;
  
        let base = saldoInicial;
        for (let i = 0; i < 4; i++) {
          iofFinal = this.iofPriceCarencia(base, this.taxaJuros, numParcelas, carencia);
          base = saldoInicial + iofFinal;
        }
  
        for (let i = 0; i < 4; i++) {
          const info = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, iofFinal, carencia, juros, false, mip);
          const saldoBase = this.calculandoJurosCarencia(info.valor_financiado, juros, carencia);
          mip = arredondarExcel(saldoBase * this.taxaPrestamista, 2);
        }
  
        informacoes = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, 0, carencia, juros, false, mip);
        saldoInicial = informacoes.valor_financiado;
  
        base = saldoInicial;
        for (let i = 0; i < 4; i++) {
          iofFinal = this.iofPriceCarencia(base, this.taxaJuros, numParcelas, carencia);
          base = saldoInicial + iofFinal;
        }
  
        let saldoOperacao;
        for (let iteracao = 0; iteracao < 2; iteracao++) {
          informacoes = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, iofFinal, carencia, juros, true, mip);
          saldoOperacao = informacoes.valor_total;
          custasOperacao = informacoes.custas_operacao;
          if (iteracao === 0) {
            iofFinal = this.iofPriceCarencia(saldoInicial + informacoes.custas_carencia, this.taxaJuros, numParcelas, carencia);
          }
        }
  
        const pgto = this.pgto(this.calculandoJurosCarencia(saldoOperacao, juros, carencia), juros, numParcelas);
        let jurosCliente = 0;
  
        for (let parcela = 0; parcela <= carencia; parcela++) {
          linhas.push(this.linha(parcela, arredondar(saldoOperacao, 2), parcela === 0 ? 0 : arredondar(jurosCliente, 2), 0, 0, 0, 0));
          jurosCliente = this.calculandoJuros(saldoOperacao, juros);
          saldoOperacao += jurosCliente;
        }
        saldoOperacao -= jurosCliente;
        let saldoNumpy = false;
  
        for (let parcela = carencia + 1; parcela <= numParcelas + carencia; parcela++) {
          jurosCliente = this.calculandoJuros(saldoOperacao, juros, saldoNumpy);
          const amortizacao = pgto - jurosCliente;
          const prestamista = this.seguroPrestamista(saldoOperacao, saldoNumpy);
          const parcelaFinal = prestamista + this.tarifaAdministracao + dfi + pgto;
          const taxas = prestamista + this.tarifaAdministracao + dfi;
  
          linhas.push(this.linha(
            parcela, arredondarTipo(saldoOperacao, 2, saldoNumpy), arredondarTipo(jurosCliente, 2, saldoNumpy),
            arredondarNumpy(amortizacao, 2), arredondarNumpy(pgto, 2), arredondarTipo(taxas, 2, saldoNumpy),
            arredondarNumpy(parcelaFinal, 2),
          ));
          saldoOperacao = this.subtraindoTotal(amortizacao, saldoOperacao, true);
          saldoNumpy = true;
        }
      }
  
      return {
        dados_retorno: linhas,
        custas_operacao: custasOperacao,
        iof: iofFinal,
        custas_segmentado: informacoes.custas_segmentado,
      };
    }
  
    // ============================================================
    //  SAC
    // ============================================================
  
    emprestimoSac(valorImovel, valorSolicitado, juros, numParcelas, carencia) {
      const dfi = valorImovel * this.taxaSeguroDfi;
      const linhas = [];
      let mip = 0;
      let iofFinal;
      let informacoes;
      let saldo;
  
      if (carencia === 0) {
        informacoes = this.calculandoFinanciamento(valorImovel, valorSolicitado, 0, mip);
        iofFinal = this.iofSac(informacoes.valor_financiado_final, juros, numParcelas, carencia);
  
        for (let i = 0; i < 4; i++) {
          informacoes = this.calculandoFinanciamento(valorImovel, valorSolicitado, iofFinal, mip);
          mip = arredondarExcel(informacoes.valor_financiado_final * this.taxaPrestamista, 2);
        }
  
        const baseIof = this.calculandoFinanciamento(valorImovel, valorSolicitado, 0, mip).valor_financiado_final;
        iofFinal = this.iofSac(baseIof, juros, numParcelas, carencia);
        informacoes = this.calculandoFinanciamento(valorImovel, valorSolicitado, iofFinal, mip);
  
        saldo = informacoes.valor_financiado_final;
        linhas.push(this.linha(0, arredondar(saldo, 2), 0, 0, 0, 0, 0));
      } else {
        informacoes = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, 0, carencia, juros, false, mip);
        iofFinal = this.iofSac(informacoes.valor_financiado, juros, numParcelas, carencia);
  
        for (let i = 0; i < 4; i++) {
          const info = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, iofFinal, carencia, juros, false, mip);
          const saldoBase = this.calculandoJurosCarencia(info.valor_financiado, juros, carencia);
          mip = arredondarExcel(saldoBase * this.taxaPrestamista, 2);
        }
  
        const baseIof = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, 0, carencia, juros, true, mip).valor_financiado;
        iofFinal = this.iofSac(baseIof, juros, numParcelas, carencia);
        informacoes = this.calculandoFinanciamentoCarencia(valorImovel, valorSolicitado, iofFinal, carencia, juros, true, mip);
  
        let saldoOperacao = informacoes.valor_total;
        saldo = this.calculandoJurosCarencia(saldoOperacao, juros, carencia);
  
        let jurosCliente = 0;
        for (let parcela = 0; parcela < carencia; parcela++) {
          linhas.push(this.linha(parcela, arredondar(saldoOperacao, 2), parcela === 0 ? 0 : arredondar(jurosCliente, 2), 0, 0, 0, 0));
          jurosCliente = this.calculandoJuros(saldoOperacao, juros);
          saldoOperacao += jurosCliente;
        }
      }
  
      const amortizacao = saldo / numParcelas;
      const inicio = carencia === 0 ? 1 : carencia;
      const fim = carencia === 0 ? numParcelas : numParcelas + carencia - 1;
  
      for (let parcela = inicio; parcela <= fim; parcela++) {
        const jurosCalculado = this.calculandoJuros(saldo, juros);
        const novoSaldo = this.subtraindoTotal(amortizacao, saldo);
        const prestamista = this.seguroPrestamista(saldo);
        saldo = novoSaldo;
        const parcelaNormal = jurosCalculado + amortizacao;
        const taxas = prestamista + this.tarifaAdministracao + dfi;
        const parcelaFinal = prestamista + this.tarifaAdministracao + dfi + parcelaNormal;
  
        linhas.push(this.linha(
          parcela, arredondar(saldo, 2), arredondar(jurosCalculado, 2), arredondar(amortizacao, 2),
          arredondar(parcelaNormal, 2), arredondar(taxas, 2), arredondar(parcelaFinal, 2),
        ));
      }
  
      return {
        dados_retorno: linhas,
        custas_operacao: informacoes.custas_operacao,
        iof: iofFinal,
        custas_segmentado: informacoes.custas_segmentado,
      };
    }
  
    // ============================================================
    //  CET e juros anuais
    // ============================================================
  
    calcularTir(fluxo, chute = 0.1, maxIteracoes = 1000, precisao = 0.00001) {
      let tir = chute;
      for (let i = 0; i < maxIteracoes; i++) {
        let vpl = 0;
        let derivada = 0;
        for (let j = 0; j < fluxo.length; j++) {
          vpl += fluxo[j] / (1 + tir) ** j;
          derivada -= (j * fluxo[j]) / (1 + tir) ** (j + 1);
        }
        if (derivada === 0) return null;
        const delta = vpl / derivada;
        tir -= delta;
        if (Math.abs(delta) < precisao) return tir;
      }
      return null;
    }
  
    montarCet(saldoInicial, carencia, parcelas) {
      const zerosCarencia = carencia >= 1 && carencia <= 3 ? new Array(carencia).fill(0) : [];
      const tirMensal = this.calcularTir([-saldoInicial, ...zerosCarencia, ...parcelas]);
      if (tirMensal === null) return null;
      const cetAnual = (1 + tirMensal) ** 12 - 1;
      return {
        tir_mensal_CET: formatarPython(tirMensal * 100, 2),
        CET_Anual: formatarPython(cetAnual * 100, 2),
      };
    }
  
    jurosAnuais(juros) {
      return {
        taxa_mensal: juros * 100,
        taxa_anual: arredondar(((1 + juros) ** 12 - 1) * 100, 2),
      };
    }
  }
  
  // ============================================================
  //  Função principal (equivale ao POST /simulacao)
  // ============================================================
  
  export function simular(dados) {
    let vlrImovel, vlrSolicitado, juros, numParcelas, carencia;
    try {
      vlrImovel = paraFloat(dados.vlr_imovel);
      vlrSolicitado = paraFloat(dados.valor_solicitado);
      juros = paraFloat(dados.juros);
      numParcelas = paraInt(dados.numero_parcelas);
      carencia = paraInt(dados.carencia);
    } catch {
      throw new SimulacaoErro('Dados incompletos recebidos ou formatação incorreta');
    }
    const tipoAmortizacao = dados.amortizacao;
  
    if (!vlrImovel || !vlrSolicitado || !juros || !numParcelas) {
      throw new SimulacaoErro('Dados incompletos recebidos');
    }
    if (tipoAmortizacao !== 'PRICE' && tipoAmortizacao !== 'SAC') {
      throw new SimulacaoErro("amortizacao deve ser 'PRICE' ou 'SAC'");
    }
  
    const sim = new Simulador(dados, juros);
    const resultado = tipoAmortizacao === 'PRICE'
      ? sim.emprestimoPrice(vlrImovel, vlrSolicitado, sim.taxaJuros, numParcelas, carencia)
      : sim.emprestimoSac(vlrImovel, vlrSolicitado, sim.taxaJuros, numParcelas, carencia);
  
    let saldoInicial = 0;
    const parcelasPagas = [];
    for (const linha of resultado.dados_retorno) {
      if (linha.parcela === 0) saldoInicial = linha.saldo_devedor;
      if (linha.parcela_final !== 0) parcelasPagas.push(linha.parcela_final);
    }
    if (parcelasPagas.length === 0) {
      throw new SimulacaoErro('Não foi possível calcular as parcelas da simulação', 500);
    }
  
    return {
      status: true,
      parcelas: resultado.dados_retorno,
      tamanho: numParcelas + carencia,
      infos_gerais: {
        Valor_do_credito: saldoInicial,
        Valor_liberado: vlrSolicitado,
        Prazo: numParcelas,
        Carencia: `0${carencia}`,
        Valor_garantia: vlrImovel,
        infos_juros: sim.jurosAnuais(sim.taxaJuros),
        ipca: 'IPCA retroativo 2 meses',
        Seguro_prestamista: '0,035%',
        Seguro_DFI: '0,014%',
        infos_CET: sim.montarCet(saldoInicial, carencia, parcelasPagas),
        IOF: resultado.iof,
        custas_segmentado: resultado.custas_segmentado,
        custas_operacao: resultado.custas_operacao,
        Amortizacao: tipoAmortizacao,
        parcela: parcelasPagas[0],
      },
    };
  }
  
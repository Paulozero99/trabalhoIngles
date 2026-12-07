
import { randomInt } from 'node:crypto'

const jogos = new Map()

const TOTAL_RODADAS = 10

const PERGUNTAS = [
    { enunciado: 'Escolha a forma correta no Present Perfect.', fraseBase: 'Ana ___ to London.', opcoes: ['has gone', 'have go', 'has go', 'have gone'], correta: 'has gone' },
    { enunciado: 'Escolha a pergunta correta no Present Perfect.', fraseBase: 'Pergunta sobre uma viagem a Paris.', opcoes: ['Have you ever visited Paris?', 'Do you ever visited Paris?', 'Did you have visit Paris?', 'You have ever visited Paris?'], correta: 'Have you ever visited Paris?' },
    { enunciado: 'Escolha a forma negativa correta.', fraseBase: 'We ___ the new movie yet.', opcoes: ["haven't seen", 'haven’t saw', 'haven’t see', 'hasn’t seen'], correta: "haven't seen" },
    { enunciado: 'Escolha a forma correta no Present Perfect.', fraseBase: 'I ___ this song before.', opcoes: ['have heard', 'has hear', 'have hear', 'has heard'], correta: 'have heard' },
    { enunciado: 'Complete a pergunta corretamente.', fraseBase: '___ your brother ___ the homework?', opcoes: ['Has / finished', 'Have / finished', 'Did / finish', 'Does / finished'], correta: 'Has / finished' },
    { enunciado: 'Escolha a forma negativa correta.', fraseBase: 'They ___ dinner.', opcoes: ["haven't eaten", 'haven’t ate', 'not have eaten', 'don’t have eaten'], correta: "haven't eaten" },
    { enunciado: 'Escolha a forma afirmativa correta.', fraseBase: 'She ___ her phone.', opcoes: ['has broken', 'have broke', 'have broken', 'has broke'], correta: 'has broken' },
    { enunciado: 'Complete a pergunta corretamente.', fraseBase: '___ they ___ in Brazil before?', opcoes: ['Have / been', 'Has / been', 'Did / be', 'Do / been'], correta: 'Have / been' },
    { enunciado: 'Escolha a forma correta no Present Perfect.', fraseBase: 'My parents ___ a new car.', opcoes: ['have bought', 'has bought', 'have buy', 'has buy'], correta: 'have bought' },
    { enunciado: 'Escolha a forma negativa correta.', fraseBase: 'He ___ the letter.', opcoes: ["hasn't written", 'haven’t wrote', 'didn’t has written', 'not has written'], correta: "hasn't written" },
    { enunciado: 'Complete a frase corretamente.', fraseBase: 'The children ___ already ___ their rooms.', opcoes: ['have / cleaned', 'has / cleaned', 'have / clean', 'did / cleaned'], correta: 'have / cleaned' },
    { enunciado: 'Escolha a pergunta correta.', fraseBase: 'Pergunta sobre o lugar onde alguém esteve.', opcoes: ['Where have you been?', 'Where did you have been?', 'Where you have been?', 'Where has you been?'], correta: 'Where have you been?' },
    { enunciado: 'Complete a frase corretamente.', fraseBase: 'Carlos ___ never ___ a marathon.', opcoes: ['has / run', 'have / ran', 'has / ran', 'have / run'], correta: 'has / run' },
    { enunciado: 'Complete a pergunta corretamente.', fraseBase: '___ the students ___ the lesson?', opcoes: ['Have / understood', 'Has / understood', 'Did / understanded', 'Do / understood'], correta: 'Have / understood' },
    { enunciado: 'Escolha a forma negativa correta.', fraseBase: 'I ___ my keys.', opcoes: ["haven't lost", 'haven’t lose', 'didn’t have lost', 'don’t have lost'], correta: "haven't lost" }
]

function sortearPergunta(perguntasUsadas = []) {
    const disponiveis = PERGUNTAS
        .map((pergunta, indice) => ({ pergunta, indice }))
        .filter(item => !perguntasUsadas.includes(item.indice))

    const lista = disponiveis.length > 0
        ? disponiveis
        : PERGUNTAS.map((pergunta, indice) => ({
            pergunta,
            indice
        }))

    return lista[randomInt(lista.length)]
}

function novaPergunta(jogo) {
    const sorteio = sortearPergunta(jogo.perguntasUsadas)

    jogo.perguntaAtual = sorteio.pergunta
    jogo.perguntasUsadas.push(sorteio.indice)
}

// Passa a vez para o próximo jogador conectado (pula quem caiu).
// Se a última rodada terminar, a partida é finalizada.

function avancarTurno(jogo) {
    if (!jogo.jogadores.some(jogador => jogador.conectado)) {
        return
    }

    for (let i = 0; i < jogo.jogadores.length; i++) {
        jogo.turnoAtual++

        if (jogo.turnoAtual >= jogo.jogadores.length) {
            jogo.turnoAtual = 0
            jogo.rodadaAtual++

            if (jogo.rodadaAtual > jogo.totalRodadas) {
                jogo.status = 'finalizado'
                jogo.perguntaAtual = null
                return
            }
        }

        if (jogo.jogadores[jogo.turnoAtual].conectado) {
            break
        }
    }

    novaPergunta(jogo)
}

export function criarJogo(codigoSala, jogadores) {
    if (
        typeof codigoSala !== 'string' ||
        !Array.isArray(jogadores) ||
        jogadores.length < 2
    ) {
        return null
    }

    const jogo = {
        codigoSala,
        status: 'aguardando',
        jogadores: jogadores.map(jogador => ({
            id: jogador.id,
            nome: jogador.nome,
            pontos: 0,
            conectado: true
        })),
        turnoAtual: 0,
        rodadaAtual: 1,
        totalRodadas: TOTAL_RODADAS,
        perguntaAtual: null,
        perguntasUsadas: [],
        historico: []
    }

    jogos.set(codigoSala, jogo)

    return jogo
}

export function buscarJogo(codigoSala) {
    return jogos.get(codigoSala) ?? null
}

export function iniciarJogo(codigoSala) {
    const jogo = buscarJogo(codigoSala)

    if (!jogo || jogo.status !== 'aguardando') {
        return null
    }

    jogo.status = 'em andamento'

    const sorteio = sortearPergunta()

    jogo.perguntaAtual = sorteio.pergunta
    jogo.perguntasUsadas.push(sorteio.indice)

    return jogo
}

export function responderPergunta(codigoSala, idJogador, resposta) {
    const jogo = buscarJogo(codigoSala)

    if (!jogo || jogo.status !== 'em andamento') {
        return null
    }

    const jogadorAtual = jogo.jogadores[jogo.turnoAtual]

    if (!jogadorAtual || jogadorAtual.id !== idJogador) {
        return null
    }

    if (
        typeof resposta !== 'string' ||
        !jogo.perguntaAtual?.opcoes.includes(resposta)
    ) {
        return null
    }

    const pontos = resposta === jogo.perguntaAtual.correta ? 1 : 0

    jogadorAtual.pontos += pontos

    jogo.historico.push({
        rodada: jogo.rodadaAtual,
        jogador: jogadorAtual.nome,
        pergunta: jogo.perguntaAtual,
        resposta,
        pontos
    })

    avancarTurno(jogo)

    return jogo
}

// Atualiza a conexão de um jogador na partida.
// Se quem caiu era o jogador da vez, a vez é pulada.
// Retorna a partida se algo mudou para os jogadores, senão null.

export function atualizarConexaoJogador(codigoSala, idJogador, conectado) {
    const jogo = buscarJogo(codigoSala)

    if (!jogo) {
        return null
    }

    const jogador = jogo.jogadores.find(item => item.id === idJogador)

    if (!jogador) {
        return null
    }

    const jogadorDaVez = jogo.jogadores[jogo.turnoAtual]
    const estavaParado = !jogadorDaVez.conectado

    jogador.conectado = conectado

    if (jogo.status !== 'em andamento') {
        return jogo
    }

    if (!conectado && jogadorDaVez.id === idJogador) {
        avancarTurno(jogo)
    }

    // Partida estava parada (todos caídos): quem volta assume a vez

    if (conectado && estavaParado) {
        jogo.turnoAtual = jogo.jogadores.indexOf(jogador)
    }

    return jogo
}

export function removerJogo(codigoSala) {
    return jogos.delete(codigoSala)
}
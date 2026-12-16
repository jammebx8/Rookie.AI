import { NextRequest, NextResponse } from 'next/server';
import { matchQuestionToSyllabusTopic, shortTopicLabel } from '@/lib/jeeSyllabus';

const BACKEND = 'https://rookie-backend.vercel.app';

function cleanMathSnippet(raw: string): string {
  return raw
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractShortConceptFromSolution(
  solution: string | null | undefined,
  topic: string,
  chapter: string
): { conceptTitle: string; coreIdea: string; keyRule: string; avoidTrap: string } {
  const shortTopic = shortTopicLabel(topic);
  const sol = cleanMathSnippet(solution || '');

  if (!sol) {
    return {
      conceptTitle: shortTopic,
      coreIdea: `This question tests ${shortTopic} from ${chapter}. Focus on writing the governing relation cleanly before substituting values.`,
      keyRule: `Identify the given quantities, constraints, and sign conventions in ${shortTopic}.`,
      avoidTrap: 'Avoid rushing the first step or skipping unit/sign verification.',
    };
  }

  // Split into meaningful sentences and distill 2-3 crisp lines
  const sentences = sol
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 18 && !/^option\s+[a-d]/i.test(s) && !/^answer:/i.test(s));

  const coreIdea =
    sentences[0]?.slice(0, 220) ||
    `Focus on applying ${shortTopic} correctly in ${chapter}.`;
  const keyRule =
    sentences[1]?.slice(0, 200) ||
    `Relate the given parameters directly using the standard ${shortTopic} formula.`;
  const avoidTrap =
    sentences.find((s) =>
      /(not|never|careful|note|sign|only if|must|provided|trap|direction|unit)/i.test(s)
    )?.slice(0, 180) ||
    `Check sign conventions, boundary conditions, and units before locking your option.`;

  return {
    conceptTitle: shortTopic,
    coreIdea,
    keyRule,
    avoidTrap,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      questionText?: string;
      solution?: string | null;
      subject?: string;
      chapter?: string;
      correctOption?: string | null;
      isGuessed?: boolean;
    };

    const subject = body.subject || 'Physics';
    const chapter = body.chapter || 'Core Concepts';
    const matched = matchQuestionToSyllabusTopic({
      subject,
      chapter,
      questionText: body.questionText,
      solutionText: body.solution,
    });

    const fallback = extractShortConceptFromSolution(body.solution, matched.topic, chapter);

    // Try fast backend concept summary if questionText is present; fall back gracefully within 4.5s
    if (body.questionText && body.questionText.trim().length > 12) {
      try {
        const res = await fetch(`${BACKEND}/solution`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(4500),
          body: JSON.stringify({
            action: 'generate_solution',
            question_text: body.questionText,
            solution: body.solution || '',
            correct_option: body.correctOption || '',
            buddy_id: '5',
            buddy_name: 'Concept Coach',
            buddy_system_prompt:
              `Explain ONLY the core concept behind this JEE question in 2-3 ultra-short, simple sentences for a serious aspirant. ` +
              `Topic: ${matched.topic} (${chapter}). ` +
              `Format strictly as:\nIdea: <1 short sentence on the underlying principle>\nKey Rule: <1 short sentence or formula>\nWatch out: <1 short sentence on the common mistake>. ` +
              `No greeting, no fluff, under 60 words total.`,
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as { solution?: string };
          const text = (data.solution || '').trim();
          if (text.length > 20) {
            const ideaMatch = text.match(/Idea:\s*(.+)/i);
            const ruleMatch = text.match(/Key Rule:\s*(.+)/i);
            const watchMatch = text.match(/Watch out:\s*(.+)/i);
            if (ideaMatch || ruleMatch) {
              return NextResponse.json({
                topic: matched.topic,
                unitName: matched.unitName,
                conceptTitle: shortTopicLabel(matched.topic),
                coreIdea: (ideaMatch?.[1] || text.split('\n')[0] || fallback.coreIdea).trim(),
                keyRule: (ruleMatch?.[1] || fallback.keyRule).trim(),
                avoidTrap: (watchMatch?.[1] || fallback.avoidTrap).trim(),
              });
            }
          }
        }
      } catch {
        // Use fast local extraction fallback
      }
    }

    return NextResponse.json({
      topic: matched.topic,
      unitName: matched.unitName,
      ...fallback,
    });
  } catch {
    return NextResponse.json({
      topic: 'Core Concept',
      unitName: '',
      conceptTitle: 'Core Concept',
      coreIdea: 'Break the problem down into the governing law and check units before calculating.',
      keyRule: 'Write down the exact relation connecting given and unknown quantities first.',
      avoidTrap: 'Do not skip sign checks or boundary assumptions.',
    });
  }
}

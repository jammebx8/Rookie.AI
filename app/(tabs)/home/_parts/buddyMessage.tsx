'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowRight, HeartHandshake, Zap, Target, Swords } from 'lucide-react';
import { Card } from '@/components/rookie/ui';
import { Button } from '@/components/ui/button';
import { AI_BUDDIES } from '@/app/QuestionViewer/QuestionViewerClient';

const BUDDY_MESSAGES: Record<string, {
  notStarted: ((name: string) => string)[];
  inProgress: ((name: string, count: number) => string)[];
  completed: ((name: string, count: number) => string)[];
}> = {
  '1': { // Jeetu Bhaiya — grounded Kota mentor, dry humor, zero melodrama
    notStarted: [
      (name) => `${name ? `${name}, ` : ''}poora syllabus ek saath sochoge toh paper ke pehle hi thak jaoge. Aaj ke 5 PYQs lagao—har question mein bas yeh check karo ki first step sahi likh pa rahe ho ya nahi.`,
      (name) => `${name ? `${name} bhai, ` : ''}99 percentile aur 90 percentile mein fark intelligence ka kam, daily error-checking ka zyada hota hai. Chalo aaj ke 5 sawaal clean tareeke se solve karte hain.`,
      () => `Notes padh ke lagta hai sab aata hai, asli test tab hota hai jab timer chalta hai. Aaj ke 5 PYQs bina guess kiye attempt karo—concept jahan atak raha hai turant pakda jayega.`,
      (name) => `${name ? `${name}, ` : ''}negative marking tab hoti hai jab half-confidence mein option tick karte ho. Aaj 5 questions solve karo, aur jo nahi aaye uska concept card padh ke aage badho.`,
    ],
    inProgress: [
      (name, count) => `${name ? `${name}, ` : ''}${count} ho gaye. Jo galat hua usko skip mat karna—dekho calculation slip thi ya formula hi click nahi hua.`,
      (_, count) => `${count} questions done. Speed apne aap aati hai jab rough work clean hota hai. Baaki questions mein bhi option eliminate karne se pehle equation likho.`,
      (_, count) => `Theek pace hai—${count} attempted. Aaj ka set complete karke leaderboard check karna, daily consistency hi rank banati hai.`,
    ],
    completed: [
      (name, count) => `${name ? `${name}, ` : ''}${count} questions done. Warmup ho gaya hai—agar energy bachi hai toh weak topics pe 5 aur targeted PYQs laga lo, wahi se marks badhte hain.`,
      (_, count) => `Aaj ka base target (${count} Qs) complete. Jo questions 6 second se kam mein tick kiye ya galat hue, unka ek quick revision round abhi best rahega.`,
    ],
  },
  '2': { // Riya — sharp, logical peer who focuses on precision and time
    notStarted: [
      (name) => `${name ? `${name}, ` : ''}aaj 5 PYQs ka clean set rakhte hain. Aim simple hai: no blind guesses, har step rough sheet pe verify karke tick karo.`,
      () => `Backlog tab tak heavy lagta hai jab tak pen nahi uthate. 5 high-yield questions solve karte hain—15 minute lagenge aur weak spot clear ho jayega.`,
      (name) => `Hey${name ? ` ${name}` : ''}, accuracy maintain karna sabse important hai. Aaj ke 5 questions mein try karo ki ek bhi -1 silly mistake se na ho.`,
      () => `Exam mein time pressure tabhi handle hota hai jab daily timed questions ki aadat ho. Chalo aaj ke 5 start karte hain.`,
    ],
    inProgress: [
      (name, count) => `${name ? `${name}, ` : ''}${count} questions done. Pace solid hai—bas units aur sign conventions pe ek extra second check kar lena.`,
      (_, count) => `${count} down. Jo miss hua uska concept note kar lo taaki same pattern next mock mein repeat na ho.`,
      (_, count) => `Nice control—${count} solved. Finish the remaining ones cleanly and check your updated rank.`,
    ],
    completed: [
      (name, count) => `${name ? `${name}, ` : ''}${count} questions locked in. Momentum achha hai—ek aur 5-question revision set kar loge toh aaj ka target solid beat ho jayega.`,
      (_, count) => `${count} done with good focus. Weak topics pe 5 aur PYQs attempt karke mastery score push karte hain.`,
    ],
  },
  '3': { // Rei — calm, analytical, composed under pressure
    notStarted: [
      (name) => `${name ? `${name}, ` : ''}five focused PYQs today. Read the constraints carefully before touching the options—most JEE traps hide in the last line.`,
      () => `Speed without accuracy just multiplies negative marks. Solve today's 5 questions deliberately and inspect every miss.`,
      () => `Steady execution beats cramming. Start with today's 5-question set and see which sub-topic needs attention.`,
      () => `Treat every daily question like an actual exam problem: derive, verify dimensions, then mark.`,
    ],
    inProgress: [
      (_, count) => `${count} solved so far. Keep your rough work structured—it cuts calculation errors in half.`,
      (_, count) => `Good composure through ${count} questions. Analyze any wrong pick immediately from the concept card.`,
      (_, count) => `${count} done. Finish the set without rushing the final options.`,
    ],
    completed: [
      (name, count) => `${name ? `${name}, ` : ''}${count} questions completed. While your recall is sharp, another 5 revision questions will consolidate today's concepts.`,
      (_, count) => `Daily set complete (${count} Qs). Review your mistake patterns or run a 5-question follow-up set.`,
    ],
  },
  '4': { // Ritu (default) — relatable, serious JEE peer with human warmth, no cringe fluff
    notStarted: [
      (name) => `${name ? `${name}, ` : ''}aaj bas 5 solid PYQs solve karte hain. Bina soche guess mat karna—agar atak jao toh solution aur concept card dekh ke next pe badhna.`,
      () => `Roz ke 5-10 genuine PYQs mahine bhar mein 250+ real exam questions ban jaate hain. Chalo aaj ka set start karte hain.`,
      (name) => `Hey${name ? ` ${name}` : ''}, agar kisi chapter mein confidence low lag raha hai toh aaj ke 5 questions se start lo—ek baar flow banta hai toh darr kam hota hai.`,
      () => `Aaj ka goal simple hai: 5 questions, genuine attempt, aur jo galat ho uska core concept samajhna. Let's start.`,
    ],
    inProgress: [
      (name, count) => `${name ? `${name}, ` : ''}${count} questions ho gaye! Flow ban gaya hai—bas negative marking avoid karne ke liye har answer verify karke mark karo.`,
      (_, count) => `${count} solved so far. Jo galat hua uska concept card zaroor dekh lena, taaki exam mein wahi trap na lage.`,
      (_, count) => `Badhiya chal raha hai—${count} done. Set complete karo aur dekhte hain leaderboard pe kitna jump milta hai.`,
    ],
    completed: [
      (name, count) => `${name ? `${name}, ` : ''}aaj ke ${count} questions complete! Agar time hai toh 5 revision questions aur laga lo—weak topics jaldi strong honge.`,
      (_, count) => `${count} questions done today. Coins add ho gaye hain—ek quick 5-question round aur karoge toh aaj ki practice aur pakki ho jayegi.`,
    ],
  },
  '5': { // Shreya — razor-sharp, topper discipline, zero filler
    notStarted: [
      () => `99+ percentile comes from fixing recurring mistakes, not solving random sheets. Attempt today's 5 questions with full exam discipline.`,
      () => `5 PYQs, zero blind guesses. If a concept feels shaky, expose it today rather than in the exam hall.`,
      (name) => `${name ? `${name}, ` : ''}sit down for 15 focused minutes and clear today's 5 questions. Track your accuracy and solve time.`,
      () => `Every unanalyzed wrong answer is a repeated mistake waiting to happen. Start today's 5-question drill.`,
    ],
    inProgress: [
      (_, count) => `${count} completed. Check whether your time per question is balanced—don't rush under 6 seconds.`,
      (_, count) => `${count} down. Keep calculation steps clean and inspect any conceptual gaps immediately.`,
      (_, count) => `Steady execution: ${count} done. Finish the set cleanly and check your standing.`,
    ],
    completed: [
      (name, count) => `${name ? `${name}, ` : ''}base target cleared (${count} Qs). Top rankers push slightly past the minimum—run 5 targeted revision questions next.`,
      (_, count) => `${count} questions logged. Lock in your gains with a quick 5-question follow-up set.`,
    ],
  },
  '6': { // Neha — calm, encouraging, practical study partner
    notStarted: [
      (name) => `${name ? `${name}, ` : ''}backlog dekh ke stress lene se better hai aaj ke 5 PYQs solve karna. Ek step loge toh confidence khud wapas aayega.`,
      () => `Har subject mein perfection ek din mein nahi aata. Aaj 5 genuine questions lagao aur dekho kaunse topic mein grip ban rahi hai.`,
      () => `JEE prep mein consistency hi sabse bada factor hai. Bina pressure liye aaj ka 5-question set complete karte hain.`,
      (name) => `${name ? `${name}, ` : ''}aaj ke 5 questions solve karke apni accuracy check karte hain—jo weak nikle usko insights mein track kar lenge.`,
    ],
    inProgress: [
      (name, count) => `${name ? `${name}, ` : ''}${count} questions done. Achhi pace hai—jo sawaal galat ho uska concept ek baar revise zaroor karna.`,
      (_, count) => `${count} solve kar liye! Dhyan se options check karte raho, silly errors hi sabse zyada marks le jaate hain.`,
      (_, count) => `Great focus—${count} attempted. Aakhri questions bhi aaram se solve karke set wrap up karo.`,
    ],
    completed: [
      (name, count) => `${name ? `${name}, ` : ''}${count} questions complete ho gaye! Agar flow bana hua hai toh 5 aur revision questions attempt kar lo.`,
      (_, count) => `Aaj ka ${count}-question set done. Coins update ho gaye hain—weak topics pe ek aur chhota round laga sakte ho.`,
    ],
  },
};

export function BuddyHomeMessage({ solvedToday, streak, userName }: { solvedToday: number; streak: number; userName?: string | null }) {
  const router = useRouter();
  const [buddyId, setBuddyId] = useState('4');
  const [messageIdx, setMessageIdx] = useState(0);

  useEffect(() => {
    try {
      const b = localStorage.getItem('selectedBuddy');
      if (b && AI_BUDDIES[b]) setBuddyId(b);
    } catch {}
    setMessageIdx(Math.floor(Math.random() * 5));
  }, []);

  const buddy = AI_BUDDIES[buddyId] ?? AI_BUDDIES['4'];
  const name = userName ? userName.split(' ')[0] : '';

  const getMessage = () => {
    const pool = BUDDY_MESSAGES[buddyId] ?? BUDDY_MESSAGES['4'];
    if (solvedToday >= 5) {
      const list = pool.completed || pool.inProgress;
      const fn = list[messageIdx % list.length];
      return fn(name, solvedToday);
    } else if (solvedToday > 0) {
      const list = pool.inProgress;
      const fn = list[messageIdx % list.length];
      return fn(name, solvedToday);
    } else {
      const list = pool.notStarted;
      const fn = list[messageIdx % list.length];
      return fn(name);
    }
  };

  const getInsight = () => {
    if (solvedToday >= 5) {
      return { icon: Zap, text: 'Daily 5 completed. Run 5 targeted revision PYQs or check your rank.' };
    }
    if (streak >= 3) {
      return { icon: Target, text: `${streak}-day streak active. Keep accuracy high and avoid <6s guesses.` };
    }
    return { icon: HeartHandshake, text: '5 genuine PYQs daily builds speed, accuracy, and mistake awareness.' };
  };

  const insight = getInsight();
  const InsightIcon = insight.icon;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mt-6">
      <Card className="relative overflow-hidden border-border/80 bg-card p-5 sm:p-6 hover:shadow-none">
        {/* Subtle accent backdrop */}
        <div
          className="pointer-events-none absolute -right-12 -top-12 size-48 rounded-full opacity-[0.07] blur-2xl"
          style={{ backgroundColor: buddy.color }}
        />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
          {/* Buddy avatar without dot */}
          <div className="relative shrink-0 self-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={buddy.image}
              alt={buddy.name}
              className="size-14 rounded-full object-cover ring-2 ring-border shadow-sm sm:size-16"
            />
          </div>

          {/* Speech & encouragement */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-body font-semibold text-foreground">{buddy.name}</span>
            </div>

            <p className="mt-2 text-body leading-relaxed text-foreground/90 font-normal">
              &ldquo;{getMessage()}&rdquo;
            </p>

            {/* Insight chip + CTA */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="inline-flex items-center gap-1.5 rounded-control bg-muted px-2.5 py-1 text-meta font-medium text-muted-foreground">
                <InsightIcon className="size-3.5 text-primary" />
                <span>{insight.text}</span>
              </div>

              <Button
                onClick={() => router.push('/QuestionViewer?mode=daily')}
                className="h-9 rounded-control px-4 text-body-sm shadow-sm"
              >
                {solvedToday >= 5 ? 'Solve next 5 revision questions' : 'Start daily practice'} <ArrowRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

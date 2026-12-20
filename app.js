/* نموذج أولي لمنصة الدروس · كل حاجة في المتصفح (localStorage) · من غير أي خدمة مدفوعة */

(function () {
  'use strict';

  var DB_KEY = 'pmh_platform_v1';
  var DB_VERSION = 1;
  /* لينك التقرير بيتبني من عنوان الصفحة اللي هي مرفوعة عليه.
     لو عايز نطاق ثابت، حطّه هنا بدل السطر ده. */
  var SITE_BASE = 'https://USERNAME.github.io/REPO/';

  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;

  var state = { quiz: null, lastAttemptId: null, pendingQuiz: false };

  /* ---------------- helpers ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtDate(ts) {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        day: 'numeric', month: 'long', year: 'numeric'
      }).format(new Date(ts));
    } catch (e) { return ''; }
  }

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  function uid(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------------- storage ---------------- */

  function readDB() {
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (!raw) return null;
      var d = JSON.parse(raw);
      return d && d.version === DB_VERSION ? d : null;
    } catch (e) { return null; }
  }

  function writeDB(d) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(d)); }
    catch (e) { toast('المتصفح مش بيسمح بحفظ البيانات'); }
  }

  async function hashPin(pin) {
    var salted = 'pmh-v1:' + pin;
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        var buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
        return Array.prototype.map.call(new Uint8Array(buf), function (b) {
          return ('00' + b.toString(16)).slice(-2);
        }).join('');
      }
    } catch (e) { /* fall through */ }
    var h = 0;
    for (var i = 0; i < salted.length; i++) h = (h * 31 + salted.charCodeAt(i)) | 0;
    return 'fb' + Math.abs(h).toString(16);
  }

  async function ensureDB() {
    var d = readDB();
    if (d) return d;

    var pinHash = await hashPin(DEMO_STUDENT.pin);
    var now = Date.now();
    var student = {
      id: DEMO_STUDENT.id,
      name: DEMO_STUDENT.name,
      grade: DEMO_STUDENT.grade,
      phone: DEMO_STUDENT.phone,
      parentPhone: DEMO_STUDENT.parentPhone,
      pinHash: pinHash,
      token: DEMO_STUDENT.token,
      consent: true,
      createdAt: now - 3 * 86400000
    };
    d = {
      version: DB_VERSION,
      students: [student],
      attempts: DEMO_ATTEMPTS.map(function (a) {
        return {
          id: uid('at_'),
          studentId: student.id,
          lessonId: a.lessonId,
          correct: a.correct,
          total: a.total,
          essay: a.essay || null,
          answers: a.answers || null,
          at: now - a.daysAgo * 86400000
        };
      }),
      currentStudentId: student.id
    };
    writeDB(d);
    return d;
  }

  /* ---------------- data views ---------------- */

  function currentStudent(db) {
    if (!db.currentStudentId) return null;
    for (var i = 0; i < db.students.length; i++) {
      if (db.students[i].id === db.currentStudentId) return db.students[i];
    }
    return null;
  }

  function attemptsOf(db, studentId) {
    return db.attempts.filter(function (a) { return a.studentId === studentId; })
      .sort(function (a, b) { return a.at - b.at; });
  }

  function pct(a) { return a && a.total ? Math.round((a.correct / a.total) * 100) : 0; }

  function lessonLabel(id) {
    var l = LESSONS[id];
    return l ? l.title : 'درس';
  }

  function noteFor(avg) {
    if (avg >= 85) return 'مستوى ممتاز ما شاء الله. كمّل بنفس الوتيرة، ومراجعة سريعة للدرس الأضعف قبل الدرس اللي بعده كفاية.';
    if (avg >= 70) return 'مستوى جيد. محتاج مراجعة للدرس الأضعف وإعادة حل أسئلته قبل التقييم الجاي.';
    if (avg > 0) return 'محتاج مراجعة. الأفضل يشوف فيديو الدرس تاني ويحل الامتحان مرة كمان، وأنا متابع معاكم.';
    return 'لسه محصلش امتحان. خليه يبدأ بدرس «' + LESSON.title + '».';
  }

  function buildReport(db, student) {
    var atts = attemptsOf(db, student.id);
    var latest = atts.length ? atts[atts.length - 1] : null;
    var avg = atts.length
      ? Math.round(atts.reduce(function (s, a) { return s + pct(a); }, 0) / atts.length)
      : 0;
    var best = null, worst = null;
    atts.forEach(function (a) {
      if (!best || pct(a) > pct(best)) best = a;
      if (!worst || pct(a) < pct(worst)) worst = a;
    });
    return { atts: atts, latest: latest, avg: avg, best: best, worst: worst, note: noteFor(avg) };
  }

  function siteBase() {
    if (SITE_BASE.indexOf('USERNAME') === -1) return SITE_BASE;
    var host = location.hostname;
    var local = !host || host === 'localhost' || host === '127.0.0.1' || location.protocol === 'file:';
    if (local) return SITE_BASE;
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }

  function shareLink(student) {
    return siteBase() + '#/report?t=' + encodeURIComponent(student.token);
  }

  /* ---------------- pages ---------------- */

  function pageLesson(db) {
    var st = currentStudent(db);
    var mcq = LESSON.questions.filter(function (q) { return q.type === 'mcq'; }).length;

    return '' +
      '<section class="card">' +
        '<div class="chips">' +
          '<span class="chip chip-gold">' + esc(LESSON.subject) + ' · ' + esc(LESSON.grade) + '</span>' +
          '<span class="chip">' + esc(LESSON.chapter) + ' · ' + esc(LESSON.lessonNo) + '</span>' +
          '<span class="chip">' + esc(LESSON.term) + '</span>' +
        '</div>' +
        '<h1 class="lesson-title">' + esc(LESSON.title) + '</h1>' +
        '<p class="lesson-sub">منهج وزارة التربية والتعليم · الشرح كامل في الفيديو</p>' +
        '<div class="video-wrap">' +
          '<iframe src="https://www.youtube.com/embed/' + LESSON.videoId + '?rel=0" ' +
            'title="' + esc(LESSON.title) + '" ' +
            'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ' +
            'referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>' +
        '</div>' +
      '</section>' +

      '<section class="card exam-cta">' +
        '<div class="exam-head">' +
          '<span class="exam-title">امتحن نفسك</span>' +
          '<span class="badge-sample">أسئلة عيّنة</span>' +
        '</div>' +
        '<p class="small muted exam-meta">' + mcq + ' أسئلة اختيار من متعدد + سؤال مقالي · تصحيح فوري</p>' +
        '<button class="btn primary" data-action="start-quiz">ابدأ الامتحان</button>' +
        '<p class="tiny muted center mt10">الأسئلة النهائية هتتاخد من كتاب التقييمات ويراجعها الأستاذ.</p>' +
      '</section>' +

      (st
        ? '<div class="student-bar"><span>مسجّل باسم <strong>' + esc(st.name) + '</strong></span>' +
          '<span class="student-bar-links">' +
            '<button class="link-btn" data-action="go-report">تقرير ولي الأمر</button>' +
            '<button class="link-btn" data-action="logout">خروج</button>' +
          '</span></div>'
        : '<div class="student-bar"><span>لسه مسجلتش؟ التسجيل بياخد دقيقة</span>' +
          '<button class="link-btn" data-action="go-register">سجّل بياناتك</button></div>') +

      '<p class="footnote">نموذج أولي · البيانات بتتحفظ في المتصفح بس · مش نسخة نهائية</p>';
  }

  function quizHead(db) {
    var i = state.quiz.index;
    var total = LESSON.questions.length;
    var done = state.quiz.answers.filter(function (a) { return a !== null; }).length;
    return '<div class="quiz-head">' +
        '<button class="link-btn" data-action="quit-quiz">خروج</button>' +
        '<span class="qcount">سؤال ' + (i + 1) + ' من ' + total + '</span>' +
        '<span class="badge-sample">عيّنة</span>' +
      '</div>' +
      '<div class="progress"><span style="width:' + Math.round((done / total) * 100) + '%"></span></div>';
  }

  function pageQuiz(db) {
    var i = state.quiz.index;
    var q = LESSON.questions[i];
    var ans = state.quiz.answers[i];
    var html = '<section class="card">' + quizHead(db);

    if (q.type === 'mcq') {
      var letters = ['أ', 'ب', 'ج', 'د'];
      var opts = q.options.map(function (o, idx) {
        var cls = 'option';
        var mark = letters[idx];
        if (ans !== null) {
          cls += ' locked';
          if (idx === q.correct) { cls += ' correct'; mark = '✓'; }
          else if (idx === ans) { cls += ' wrong'; mark = '✕'; }
          else { cls += ' dim'; }
        }
        return '<button class="' + cls + '" data-action="pick" data-i="' + idx + '"' +
          (ans !== null ? ' disabled' : '') + '>' +
          '<span class="opt-mark">' + mark + '</span>' +
          '<span class="opt-text">' + esc(o) + '</span>' +
        '</button>';
      }).join('');

      var fb = '';
      if (ans !== null) {
        var ok = ans === q.correct;
        fb = '<div class="feedback ' + (ok ? 'ok' : 'no') + '">' +
          '<strong>' + (ok ? 'إجابة صحيحة' : 'إجابة غير صحيحة') + '</strong>' +
          esc(q.explain) + '</div>';
      }

      html += '<h2 class="q-text"><span class="qnum">' + (i + 1) + '.</span>' + esc(q.text) + '</h2>' +
        '<div class="options">' + opts + '</div>' + fb +
        '<div class="quiz-actions"><button class="btn primary" data-action="next"' +
          (ans === null ? ' disabled' : '') + '>التالي</button></div>';
    } else {
      html += '<h2 class="q-text"><span class="qnum">' + (i + 1) + '.</span>' + esc(q.text) + '</h2>' +
        '<div class="essay-box">' +
          '<textarea id="essay" maxlength="600" placeholder="اكتب إجابتك هنا...">' + esc(ans || '') + '</textarea>' +
          '<div class="counter"><span id="essay-count">' + (ans ? ans.length : 0) + '</span> / 600</div>' +
          '<div class="essay-note"><span aria-hidden="true">✍️</span>' +
            '<span>السؤال المقالي بيتحفظ زي ما كتبته، والأستاذ هو اللي بيصححه.</span></div>' +
        '</div>' +
        '<div class="quiz-actions"><button class="btn primary" data-action="submit">سلّم الامتحان</button></div>';
    }

    return html + '</section>';
  }

  function pageResult(db) {
    var st = currentStudent(db);
    if (!st) return pageLogin(db);

    var att = null;
    if (state.lastAttemptId) {
      att = db.attempts.filter(function (a) { return a.id === state.lastAttemptId; })[0] || null;
    }
    if (!att) {
      var all = attemptsOf(db, st.id);
      att = all.length ? all[all.length - 1] : null;
    }
    if (!att) {
      return '<section class="card center">' +
        '<h1>لسه مفيش نتيجة</h1>' +
        '<p class="small muted mt8">ابدأ الامتحان الأول وبعدها هتلاقي نتيجتك هنا.</p>' +
        '<button class="btn primary mt14" data-action="start-quiz">ابدأ الامتحان</button>' +
      '</section>';
    }

    var p = pct(att);
    var review = LESSON.questions.map(function (q, idx) {
      if (q.type === 'essay') {
        return '<li><div class="rq">' + (idx + 1) + '. ' + esc(q.text) + '</div>' +
          '<div class="ra"><span class="tag wait">هيصححه الأستاذ</span>' +
          '<span>' + (att.essay ? 'إجابتك محفوظة' : 'مفيش إجابة مكتوبة') + '</span></div></li>';
      }
      return '';
    }).join('');

    /* إجابات الاختيار من متعدد: من الامتحان الحالي لو موجود، وإلا من بيانات العرض */
    var mcqReview = '';
    if (att.answers && att.answers.length) {
      mcqReview = LESSON.questions.map(function (q, idx) {
        if (q.type !== 'mcq') return '';
        var chosen = att.answers[idx];
        var ok = chosen === q.correct;
        return '<li><div class="rq">' + (idx + 1) + '. ' + esc(q.text) + '</div>' +
          '<div class="ra"><span class="tag ' + (ok ? 'ok' : 'no') + '">' + (ok ? 'صح' : 'غلط') + '</span>' +
          '<span>إجابتك: ' + esc(q.options[chosen] || 'مفيش') + '</span></div>' +
          (!ok ? '<div class="ra mt8"><span class="tag ok">الصح</span><span>' + esc(q.options[q.correct]) + '</span></div>' : '') +
        '</li>';
      }).join('');
    } else {
      mcqReview = '<li><div class="ra"><span>الدرجة دي محفوظة من امتحان سابق. تفاصيل الإجابات بتظهر بعد الامتحان الجديد.</span></div></li>';
    }

    return '' +
      '<section class="card score-card">' +
        '<div class="ring" style="--pct:' + p + '%">' +
          '<div><div class="score">' + att.correct + '</div><div class="of">من ' + att.total + '</div></div>' +
        '</div>' +
        '<div class="result-title">خلصت الامتحان</div>' +
        '<div class="result-sub">' + esc(lessonLabel(att.lessonId)) + ' · ' + esc(st.name) + '</div>' +
        '<div class="pending"><span aria-hidden="true">✍️</span><span>سؤال المقالي بانتظار تصحيح الأستاذ</span></div>' +
      '</section>' +

      '<section class="card">' +
        '<h2 class="mb10">مراجعة الإجابات</h2>' +
        '<ul class="review">' + mcqReview + review + '</ul>' +
      '</section>' +

      '<div class="quiz-actions">' +
        '<button class="btn primary" data-action="go-report">تقرير ولي الأمر</button>' +
        '<button class="btn ghost" data-action="back-lesson">ارجع للدرس</button>' +
      '</div>';
  }

  function pageRegister(db) {
    return '' +
      '<section class="card">' +
        '<h1>تسجيل الطالب</h1>' +
        '<p class="small muted mt8">دقيقة واحدة، وبعدها تدخل برقم تليفونك وPIN من ٤ أرقام.</p>' +
        '<div class="chips mt10">' +
          '<span class="chip chip-gold">علوم · رابعة ابتدائي</span>' +
          '<span class="chip">الترم الأول</span>' +
        '</div>' +
        '<form class="form-grid mt14" novalidate>' +
          '<div class="field" id="f-name">' +
            '<label for="reg-name">اسم الطالب</label>' +
            '<input class="input" id="reg-name" type="text" autocomplete="name" placeholder="اكتب الاسم بالكامل">' +
            '<span class="err-msg">اكتب اسم الطالب (٣ حروف على الأقل).</span>' +
          '</div>' +
          '<div class="field" id="f-phone">' +
            '<label for="reg-phone">رقم تليفون الطالب</label>' +
            '<input class="input ltr" id="reg-phone" type="tel" inputmode="numeric" maxlength="11" autocomplete="tel" placeholder="01xxxxxxxxx">' +
            '<span class="hint">الرقم ده هو اللي هتدخل بيه.</span>' +
            '<span class="err-msg">رقم مصري من ١١ رقم، يبدأ بـ 010 أو 011 أو 012 أو 015.</span>' +
          '</div>' +
          '<div class="field" id="f-parent">' +
            '<label for="reg-parent">رقم تليفون ولي الأمر</label>' +
            '<input class="input ltr" id="reg-parent" type="tel" inputmode="numeric" maxlength="11" placeholder="01xxxxxxxxx">' +
            '<span class="hint">عليه هيتبعت تقرير مستوى الطالب على واتساب.</span>' +
            '<span class="err-msg">اكتب رقم ولي الأمر صح.</span>' +
          '</div>' +
          '<div class="field" id="f-consent">' +
            '<label class="consent" for="reg-consent">' +
              '<input type="checkbox" id="reg-consent">' +
              '<span>أوافق بصفتي ولي الأمر على تسجيل ابني/ابنتي في المنصة، وعلى استخدام رقمي للتواصل بخصوص مستوى الطالب.</span>' +
            '</label>' +
            '<span class="err-msg">موافقة ولي الأمر مطلوبة قبل التسجيل.</span>' +
          '</div>' +
          '<div class="field" id="f-pin">' +
            '<label for="reg-pin">PIN من ٤ أرقام</label>' +
            '<input class="input pin ltr" id="reg-pin" type="password" inputmode="numeric" maxlength="4" placeholder="••••">' +
            '<span class="err-msg">الـPIN لازم يكون ٤ أرقام.</span>' +
          '</div>' +
          '<div class="field" id="f-pin2">' +
            '<label for="reg-pin2">تأكيد الـPIN</label>' +
            '<input class="input pin ltr" id="reg-pin2" type="password" inputmode="numeric" maxlength="4" placeholder="••••">' +
            '<span class="err-msg">الرقمين مش زي بعض.</span>' +
          '</div>' +
          '<button class="btn primary" type="button" data-action="register">سجّل وابدأ الامتحان</button>' +
        '</form>' +
        '<p class="form-note">مفيش إيميل، ولا حساب جوجل، ولا تاريخ ميلاد.</p>' +
        '<p class="form-note">عندك حساب؟ <button class="link-btn" data-action="go-login">دخول الطالب</button></p>' +
      '</section>';
  }

  function pageLogin(db, msg) {
    return '' +
      '<section class="card">' +
        '<h1>دخول الطالب</h1>' +
        '<p class="small muted mt8">برقم التليفون والـPIN اللي اخترتهم وقت التسجيل.</p>' +
        '<div class="feedback no mt14" id="login-error"' + (msg ? '' : ' hidden') + '>' +
          (msg ? '<strong>مش عارفين ندخلك</strong>' + esc(msg) : '') +
        '</div>' +
        '<form class="form-grid mt14" novalidate>' +
          '<div class="field" id="f-lphone">' +
            '<label for="log-phone">رقم التليفون</label>' +
            '<input class="input ltr" id="log-phone" type="tel" inputmode="numeric" maxlength="11" placeholder="01xxxxxxxxx">' +
            '<span class="err-msg">اكتب رقم التليفون.</span>' +
          '</div>' +
          '<div class="field" id="f-lpin">' +
            '<label for="log-pin">PIN</label>' +
            '<input class="input pin ltr" id="log-pin" type="password" inputmode="numeric" maxlength="4" placeholder="••••">' +
            '<span class="err-msg">PIN ٤ أرقام.</span>' +
          '</div>' +
          '<button class="btn primary" type="button" data-action="login">دخول</button>' +
        '</form>' +
        '<p class="form-note">لسه مسجلتش؟ <button class="link-btn" data-action="go-register">سجّل من هنا</button></p>' +
      '</section>';
  }

  function pageReport(db, params) {
    var token = params.get('t');
    var student = null;
    var mode = 'teacher';

    if (token) {
      student = db.students.filter(function (s) { return s.token === token; })[0] || null;
      mode = 'parent';
      if (!student) {
        return '<section class="card center">' +
          '<h1>اللينك مش صحيح</h1>' +
          '<p class="small muted mt8">رابط التقرير مش مطابق لأي طالب. اطلب اللينك من الأستاذ تاني.</p>' +
          '<button class="btn ghost mt14" data-action="back-lesson">ارجع للدرس</button>' +
        '</section>';
      }
    } else {
      student = currentStudent(db);
    }

    if (!student) return pageLogin(db);

    var rep = buildReport(db, student);
    var latest = rep.latest;
    var essayPending = latest && !latest.essayScore && latest.lessonId === LESSON.id;

    var lessonRow = latest
      ? esc(lessonLabel(latest.lessonId)) + ' · <em>' + latest.correct + ' من ' + latest.total + '</em>' +
        (essayPending ? ' · المقالي بانتظار التصحيح' : '')
      : 'لسه محصلش امتحان';

    var bestRow = rep.best ? esc(lessonLabel(rep.best.lessonId)) + ' · <em>' + pct(rep.best) + '%</em>' : '—';
    var worstRow = rep.worst ? esc(lessonLabel(rep.worst.lessonId)) + ' · <em>' + pct(rep.worst) + '%</em>' : '—';

    var teacherBlock = mode === 'teacher'
      ? '<div class="wa-block">' +
          '<button class="btn wa" data-action="wa">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
              '<path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.8 14.03c-.24.68-1.4 1.3-1.93 1.35-.53.05-1.02.07-1.76-.11-.44-.11-1.01-.31-1.75-.63-3.08-1.33-5.09-4.43-5.24-4.63-.15-.2-1.25-1.66-1.25-3.17 0-1.51.79-2.25 1.07-2.56.28-.31.61-.38.82-.38.2 0 .41 0 .59.01.19.01.44-.07.69.53.25.6.86 2.11.94 2.26.08.15.13.33.03.53-.1.2-.15.33-.3.51-.15.18-.31.4-.44.53-.15.15-.3.31-.13.61.17.3.76 1.25 1.63 2.03 1.12 1 2.06 1.31 2.36 1.46.3.15.47.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.71.81 2 .96.3.15.5.22.57.35.07.13.07.75-.17 1.43z"/>' +
            '</svg>' +
            '<span>إرسال التقرير على واتساب</span>' +
          '</button>' +
          '<p class="tiny muted">الرسالة بتتفتح جاهزة في واتساب، والأستاذ بيدوس إرسال بنفسه.</p>' +
        '</div>' +
        '<div class="link-block">' +
          '<label for="share-link">لينك التقرير الثابت (يفتح من غير تسجيل دخول)</label>' +
          '<div class="link-row">' +
            '<div class="link-text" id="share-link">' + esc(shareLink(student)) + '</div>' +
            '<button class="btn ghost" data-action="copy">نسخ</button>' +
          '</div>' +
        '</div>'
      : '<p class="footnote">تقرير من الأستاذ محمد حافظ · معلم العلوم والرياضيات</p>';

    return '' +
      '<section class="card report-card">' +
        '<div class="report-top">' +
          '<span class="report-kicker">تقرير ولي الأمر</span>' +
          '<span class="report-date">' + esc(fmtDate(Date.now())) + '</span>' +
        '</div>' +
        '<div class="report-body">' +
          '<div class="report-student">' + esc(student.name) + '</div>' +
          '<div class="report-grade">' + esc(student.grade) + ' · علوم</div>' +
          '<div class="rows">' +
            '<div class="row"><span class="k">الطالب والصف</span><span class="v">' + esc(student.name) + ' · ' + esc(student.grade) + '</span></div>' +
            '<div class="row"><span class="k">الدرس ودرجته</span><span class="v">' + lessonRow + '</span></div>' +
            '<div class="row"><span class="k">المتوسط</span><span class="v"><em>' + rep.avg + '%</em> من ' + rep.atts.length + ' امتحانات</span></div>' +
            '<div class="row"><span class="k">أقوى درس</span><span class="v">' + bestRow + '</span></div>' +
            '<div class="row"><span class="k">أضعف درس</span><span class="v">' + worstRow + '</span></div>' +
            '<div class="row"><span class="k">ملاحظة</span><span class="v">' + esc(rep.note) + '</span></div>' +
          '</div>' +
          teacherBlock +
        '</div>' +
      '</section>' +
      (mode === 'teacher'
        ? '<div class="quiz-actions"><button class="btn ghost" data-action="back-lesson">ارجع للدرس</button>' +
          '<button class="btn ghost" data-action="logout">تسجيل خروج</button></div>'
        : '<div class="quiz-actions"><button class="btn ghost" data-action="back-lesson">ارجع لصفحة الدرس</button></div>');
  }

  /* ---------------- whatsapp ---------------- */

  function buildWaMessage(db, student) {
    var rep = buildReport(db, student);
    var latest = rep.latest;
    var lines = [
      'تقرير الطالب: ' + student.name + ' · ' + student.grade,
      'الدرس: ' + (latest ? lessonLabel(latest.lessonId) + ' · ' + latest.correct + ' من ' + latest.total : 'لسه محصلش امتحان'),
      'المتوسط: ' + rep.avg + '%',
      'أقوى درس: ' + (rep.best ? lessonLabel(rep.best.lessonId) + ' · ' + pct(rep.best) + '%' : '—'),
      'أضعف درس: ' + (rep.worst ? lessonLabel(rep.worst.lessonId) + ' · ' + pct(rep.worst) + '%' : '—'),
      'ملاحظة: ' + rep.note,
      'التقرير كامل: ' + shareLink(student)
    ];
    return lines.join('\n');
  }

  function openWhatsApp(db, student) {
    var msg = buildWaMessage(db, student);
    var intl = '20' + student.parentPhone.replace(/^0/, '');
    var url = 'https://wa.me/' + intl + '?text=' + encodeURIComponent(msg);
    window.open(url, '_blank', 'noopener');
    toast('الرسالة اتفتحت في واتساب، دوس إرسال');
  }

  /* ---------------- routing ---------------- */

  function parseHash() {
    var raw = location.hash.replace(/^#\/?/, '');
    var parts = raw.split('?');
    var path = parts[0] || 'lesson';
    return { path: path, params: new URLSearchParams(parts[1] || '') };
  }

  function startQuizState() {
    state.quiz = {
      index: 0,
      answers: new Array(LESSON.questions.length).fill(null)
    };
  }

  function renderQuiz(db) {
    app.innerHTML = pageQuiz(db);
  }

  async function route() {
    var db = await ensureDB();
    var r = parseHash();
    var html = '';

    if (r.path === 'quiz') {
      if (!currentStudent(db)) {
        state.pendingQuiz = true;
        html = pageLogin(db, 'سجّل أو ادخل الأول، وبعدها الامتحان يبدأ على طول.');
      } else {
        if (!state.quiz) startQuizState();
        html = pageQuiz(db);
      }
    } else if (r.path === 'result') {
      html = pageResult(db);
    } else if (r.path === 'register') {
      html = pageRegister(db);
    } else if (r.path === 'login') {
      html = pageLogin(db);
    } else if (r.path === 'report') {
      html = pageReport(db, r.params);
    } else {
      html = pageLesson(db);
    }

    app.innerHTML = html;
    window.scrollTo(0, 0);

    /* معاينة للتصوير بس: #/quiz?pick=2 بيعلّم اختيار على السؤال الحالي */
    if (r.path === 'quiz' && state.quiz) {
      var qn = r.params.get('q');
      if (qn !== null) {
        var ni = parseInt(qn, 10) - 1;
        if (ni >= 0 && ni < LESSON.questions.length) {
          state.quiz.index = ni;
          app.innerHTML = pageQuiz(db);
        }
      }
      var pick = r.params.get('pick');
      if (pick !== null) {
        var i = state.quiz.index;
        var q = LESSON.questions[i];
        var idx = parseInt(pick, 10);
        if (q.type === 'mcq' && state.quiz.answers[i] === null && idx >= 0 && idx < q.options.length) {
          state.quiz.answers[i] = idx;
          renderQuiz(db);
        }
      }
    }
  }

  /* ---------------- actions ---------------- */

  function setFieldError(id, on) {
    var el = document.getElementById(id);
    if (el) el.classList.toggle('err', !!on);
  }

  function validPhone(v) { return /^01[0125][0-9]{8}$/.test(v); }

  function showLoginError(msg) {
    var box = document.getElementById('login-error');
    if (!box) return;
    box.hidden = false;
    box.innerHTML = '<strong>مش عارفين ندخلك</strong>' + esc(msg);
  }

  document.addEventListener('click', async function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var action = el.getAttribute('data-action');
    var db = await ensureDB();

    if (action === 'start-quiz') {
      if (!currentStudent(db)) { state.pendingQuiz = true; location.hash = '#/register'; return; }
      startQuizState();
      location.hash = '#/quiz';
      if (location.hash === '#/quiz') route();
      return;
    }

    if (action === 'pick') {
      if (!state.quiz) return;
      var qi = state.quiz.index;
      var qq = LESSON.questions[qi];
      if (qq.type !== 'mcq' || state.quiz.answers[qi] !== null) return;
      state.quiz.answers[qi] = parseInt(el.getAttribute('data-i'), 10);
      renderQuiz(db);
      return;
    }

    if (action === 'next') {
      if (!state.quiz) return;
      if (state.quiz.answers[state.quiz.index] === null) return;
      if (state.quiz.index < LESSON.questions.length - 1) {
        state.quiz.index++;
        renderQuiz(db);
      }
      return;
    }

    if (action === 'submit') {
      if (!state.quiz) return;
      var st = currentStudent(db);
      if (!st) { location.hash = '#/login'; return; }
      var essayEl = document.getElementById('essay');
      var essay = essayEl ? essayEl.value.trim() : '';
      state.quiz.answers[LESSON.questions.length - 1] = essay;

      var correct = 0, total = 0;
      LESSON.questions.forEach(function (q, idx) {
        if (q.type === 'mcq') {
          total++;
          if (state.quiz.answers[idx] === q.correct) correct++;
        }
      });

      var attempt = {
        id: uid('at_'),
        studentId: st.id,
        lessonId: LESSON.id,
        correct: correct,
        total: total,
        essay: essay,
        answers: state.quiz.answers.slice(0, total),
        at: Date.now()
      };
      db.attempts.push(attempt);
      writeDB(db);
      state.lastAttemptId = attempt.id;
      state.quiz = null;
      location.hash = '#/result';
      if (location.hash === '#/result') route();
      return;
    }

    if (action === 'quit-quiz') {
      state.quiz = null;
      location.hash = '#/lesson';
      return;
    }

    if (action === 'register') {
      var name = (document.getElementById('reg-name').value || '').trim();
      var phone = (document.getElementById('reg-phone').value || '').trim();
      var parent = (document.getElementById('reg-parent').value || '').trim();
      var consent = document.getElementById('reg-consent').checked;
      var pin = (document.getElementById('reg-pin').value || '').trim();
      var pin2 = (document.getElementById('reg-pin2').value || '').trim();

      var bad = false;
      setFieldError('f-name', name.length < 3); if (name.length < 3) bad = true;
      setFieldError('f-phone', !validPhone(phone)); if (!validPhone(phone)) bad = true;
      setFieldError('f-parent', !validPhone(parent)); if (!validPhone(parent)) bad = true;
      setFieldError('f-consent', !consent); if (!consent) bad = true;
      setFieldError('f-pin', !/^[0-9]{4}$/.test(pin)); if (!/^[0-9]{4}$/.test(pin)) bad = true;
      setFieldError('f-pin2', pin2 !== pin || pin2.length !== 4); if (pin2 !== pin || pin2.length !== 4) bad = true;

      var dup = db.students.filter(function (s) { return s.phone === phone; })[0];
      if (dup) {
        setFieldError('f-phone', true);
        toast('الرقم ده مسجل قبل كده، ادخل بيه');
        bad = true;
      }
      if (bad) return;

      var student = {
        id: uid('st_'),
        name: name,
        grade: LESSON.grade,
        phone: phone,
        parentPhone: parent,
        pinHash: await hashPin(pin),
        token: Math.random().toString(36).slice(2, 10),
        consent: true,
        createdAt: Date.now()
      };
      db.students.push(student);
      db.currentStudentId = student.id;
      writeDB(db);
      state.pendingQuiz = false;
      startQuizState();
      location.hash = '#/quiz';
      toast('تم التسجيل، بالتوفيق');
      if (location.hash === '#/quiz') route();
      return;
    }

    if (action === 'login') {
      var lphone = (document.getElementById('log-phone').value || '').trim();
      var lpin = (document.getElementById('log-pin').value || '').trim();
      setFieldError('f-lphone', !validPhone(lphone));
      setFieldError('f-lpin', !/^[0-9]{4}$/.test(lpin));
      if (!validPhone(lphone) || !/^[0-9]{4}$/.test(lpin)) return;

      var found = db.students.filter(function (s) { return s.phone === lphone; })[0];
      if (!found) { showLoginError('الرقم ده مش مسجل عندنا.'); return; }
      var h = await hashPin(lpin);
      if (h !== found.pinHash) { showLoginError('الـPIN غلط، جرب تاني.'); return; }

      db.currentStudentId = found.id;
      writeDB(db);
      if (state.pendingQuiz) { state.pendingQuiz = false; startQuizState(); location.hash = '#/quiz'; }
      else { location.hash = '#/lesson'; }
      return;
    }

    if (action === 'logout') {
      db.currentStudentId = null;
      writeDB(db);
      if (location.hash === '#/lesson' || location.hash === '') { route(); }
      else { location.hash = '#/lesson'; }
      return;
    }

    if (action === 'go-report') { location.hash = '#/report'; return; }
    if (action === 'go-register') { location.hash = '#/register'; return; }
    if (action === 'go-login') { location.hash = '#/login'; return; }
    if (action === 'back-lesson') { location.hash = '#/lesson'; return; }

    if (action === 'wa') {
      var s = currentStudent(db);
      if (s) openWhatsApp(db, s);
      return;
    }

    if (action === 'copy') {
      var box = document.getElementById('share-link');
      if (!box) return;
      var text = (box.textContent || '').trim();
      try {
        await navigator.clipboard.writeText(text);
        toast('اللينك اتنسخ');
      } catch (err) {
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          toast('اللينك اتنسخ');
        } catch (e2) { toast('انسخ اللينك يدوي من الخانة'); }
      }
      return;
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'essay') {
      var counter = document.getElementById('essay-count');
      if (counter) counter.textContent = e.target.value.length;
    }
  });

  window.addEventListener('hashchange', route);

  /* ---------------- boot ---------------- */

  ensureDB().then(function () {
    if (!location.hash) location.hash = '#/lesson';
    route();
  });
})();

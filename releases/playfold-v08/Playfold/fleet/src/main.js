import { cutScene } from './encounter.js'
import { course, recover, simulate, HZ } from './flight.ts'
import { FlightScene } from './flightScene.js'
import { mount } from './runtime.js'
const app = mount(document, {
  spec: window.__PF_BLUEPRINT__ || {
    story: true,
    deep: true,
    counter: true,
    pursuit: true,
    harbor: true,
    logistics: true,
    duel: true,
    grid: 'standard',
  },
})
if (__DEBUG__) {
  window.sim = app
  app.ready.then(() => {
    app.sampleFlight = (leg, t, style = 'path', withUI = true) => {
      app.lock = true
      if (!app.saga.f || app.saga.f.course.id !== leg || app.screen !== 'flight') app.saga.test(leg)
      const s = app.saga,
        credits = style === 'decoy' ? (s.f?.course?.ghosts ?? 0) : 0
      const fly = simulate(app.spec, leg, style, credits)
      s.f = recover(fly.course, fly.log, Math.round(Math.max(0, t) * HZ))
      s.age = s.offset + t
      s.visor.toastUntil = -1
      if (app.u.probe) app.u.probe.lastCapture = -100
      app.render(0)
      app.$('flight').hidden = !withUI
      return [s.f.s, s.f.signals, s.f.damage, s.f.result]
    }
    app.seekCut = (leg, t) => {
      app.lock = true
      app.field?.hide()
      if (!app.viz) app.viz = new FlightScene(app.u)
      app.show('home')
      app.$('home').hidden = true
      app.u.probe.lastCapture = -100
      cutScene(app.viz, leg, t)
      app.dirty = false
      return [leg, t]
    }
    app.seekFlight = (leg, t, style = 'path', opening = 1) => {
      app.lock = true
      app.field?.hide()
      if (!app.viz) app.viz = new FlightScene(app.u)
      app.show('home')
      app.$('home').hidden = true
      const f = simulate(app.spec, leg, style)
      const test = (app.fl = recover(course(app.spec, leg), f.log, Math.round(t * HZ)))
      app.u.probe.lastCapture = -100
      app.viz.render(test, opening)
      app.dirty = false
      return [test.x, test.y, test.s, test.target, test.signals, test.result]
    }
    app.seekFrame = (t, film = true) => {
      if (!app.f || app.screen !== 'theater') app.film()
      app.lock = true
      app.u.probe.lastCapture = -100
      app.seek((t * 60) / app.f.schedule.duration)
      app.show(film ? 'theater' : 'command')
      if (film) app.clean(true)
      app.render(0)
    }
  })
}

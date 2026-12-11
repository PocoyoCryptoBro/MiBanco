import statistics
import threading
import time
from datetime import date


def _e(x):
    return "{:,.2f}".format(x).replace(",", "X").replace(".", ",").replace("X", ".")


def register(app, db):
    with db() as con:
        con.execute("CREATE TABLE IF NOT EXISTS avisos_estado(k TEXT PRIMARY KEY, v TEXT)")
        con.commit()

    def revisar():
        enviar = getattr(app.state, "push_enviar", None)
        if enviar is None:
            return
        avisos = []
        with db() as con:
            mx = con.execute("SELECT COALESCE(MAX(id),0) FROM transactions").fetchone()[0]
            r = con.execute("SELECT v FROM avisos_estado WHERE k='ult_id'").fetchone()
            if r is None:
                con.execute("INSERT INTO avisos_estado VALUES('ult_id',?)", (str(mx),))
                con.commit()
                return
            ult = int(r[0])
            if mx <= ult:
                return
            nuevos = con.execute(
                "SELECT id, booking_date, amount, COALESCE(NULLIF(counterparty,''), description), category "
                "FROM transactions WHERE id>? AND amount<0 AND category!='Transferencia' ORDER BY id", (ult,)).fetchall()
            for id_, fecha, imp, desc, cat in nuevos:
                g = -imp
                desc = str(desc or "").strip()
                hist = [-a for (a,) in con.execute(
                    "SELECT amount FROM transactions WHERE id<? AND amount<0 AND category=? "
                    "AND booking_date>=date(?, '-180 day')", (id_, cat, fecha)).fetchall()]
                if len(hist) >= 5 and g >= 30:
                    med = statistics.median(hist)
                    if g > 3 * med:
                        avisos.append(("Gasto inusual", "%s: %s EUR (lo normal en %s ronda %s EUR)" % (desc[:40], _e(g), cat, _e(med))))
                        continue
                if len(desc) >= 4:
                    previos = con.execute(
                        "SELECT booking_date, amount FROM transactions WHERE id<? AND amount<0 "
                        "AND lower(COALESCE(NULLIF(counterparty,''), description)) LIKE ? "
                        "AND booking_date>=date(?, '-70 day')", (id_, desc[:12].lower() + "%", fecha)).fetchall()
                    if len(previos) == 1:
                        pf, pa = previos[0]
                        try:
                            dias = (date.fromisoformat(fecha[:10]) - date.fromisoformat(pf[:10])).days
                        except Exception:
                            dias = 0
                        if 25 <= dias <= 35 and abs(-pa - g) <= 0.1 * g:
                            avisos.append(("Posible suscripcion nueva", "%s: %s EUR, ya van 2 meses seguidos" % (desc[:40], _e(g))))
            con.execute("UPDATE avisos_estado SET v=? WHERE k='ult_id'", (str(mx),))
            con.commit()
        for tit, cuerpo in avisos[:5]:
            try:
                enviar(tit, cuerpo)
            except Exception as e:
                print("avisos: envio", e, flush=True)

    def bucle():
        time.sleep(60)
        while True:
            try:
                revisar()
            except Exception as e:
                print("avisos: error", e, flush=True)
            time.sleep(300)

    threading.Thread(target=bucle, daemon=True).start()

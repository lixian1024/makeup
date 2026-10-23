function createRepository(db) {
  const store = (target) => ({
    async get(collection, id) {
      try {
        const data = (await target.collection(collection).doc(id).get()).data;
        if (!data) return null;
        const { _id, ...row } = data;
        return row;
      } catch (error) {
        if (
          /not exist|not found|DOCUMENT_NOT_EXIST|-502005/i.test(
            error.message || error.errMsg || "",
          )
        )
          return null;
        throw error;
      }
    },
    async put(collection, id, data) {
      await target.collection(collection).doc(id).set({ data });
    },
  });
  return {
    ...store(db),
    async list(collection, where) {
      const result = [];
      let offset = 0;
      while (true) {
        const page = await db
          .collection(collection)
          .where(where)
          .orderBy("_id", "asc")
          .skip(offset)
          .limit(100)
          .get();
        result.push(
          ...page.data.map((x) => {
            const { _id, ...row } = x;
            return row;
          }),
        );
        if (page.data.length < 100) break;
        offset += 100;
      }
      return result;
    },
    transaction(fn) {
      return db.runTransaction((tx) => fn(store(tx)));
    },
  };
}
module.exports = { createRepository };

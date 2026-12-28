// Only for refetchable data. Never evict tabs, library records or pending requests.
class RecentCache extends Map {
  constructor(limit) {
    super();
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid cache size');
    this.limit = limit;
  }
  get(key) {
    const value = super.get(key);
    if (super.has(key)) this.set(key, value);
    return value;
  }
  set(key, value) {
    super.delete(key);
    super.set(key, value);
    if (this.size > this.limit) super.delete(this.keys().next().value);
    return this;
  }
}
module.exports = { RecentCache };

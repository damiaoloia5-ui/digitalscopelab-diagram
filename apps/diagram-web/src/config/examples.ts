/**
 * 示例库（Phase 6.4.3）：文本→图入口的真实示例集合。
 *
 * 纪律：示例必须是**可真实解析出图**的合法源（与各解析器语法一致），
 * 禁占位假数据；标签经词典本地化，源文本保持领域原文。
 */

export interface SourceExample {
  id: string
  source: string
}

export const SQL_EXAMPLES: readonly SourceExample[] = [
  {
    id: 'school',
    source: `CREATE TABLE teachers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(40) NOT NULL COMMENT '姓名',
  title ENUM('助教', '讲师', '副教授', '教授') DEFAULT '讲师',
  PRIMARY KEY (id)
) COMMENT='教师';

CREATE TABLE courses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL COMMENT '课程编号',
  name VARCHAR(80) NOT NULL,
  credit DECIMAL(3,1) NOT NULL DEFAULT 2.0,
  teacher_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_code (code),
  CONSTRAINT fk_course_teacher FOREIGN KEY (teacher_id) REFERENCES teachers (id)
) COMMENT='课程';

CREATE TABLE students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '学号',
  name VARCHAR(40) NOT NULL,
  grade SMALLINT UNSIGNED NOT NULL DEFAULT 2026,
  PRIMARY KEY (id)
) COMMENT='学生';

CREATE TABLE enrollments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  score DECIMAL(5,2) DEFAULT NULL COMMENT '成绩',
  PRIMARY KEY (id),
  KEY idx_student (student_id),
  CONSTRAINT fk_enroll_student FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT fk_enroll_course FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE
) COMMENT='选课';`,
  },
  {
    id: 'blog',
    source: `CREATE TABLE users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(120) NOT NULL,
  display_name VARCHAR(60) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_email (email)
) COMMENT='用户';

CREATE TABLE posts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  author_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  status ENUM('draft', 'published') NOT NULL DEFAULT 'draft',
  published_at DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_author (author_id),
  CONSTRAINT fk_post_author FOREIGN KEY (author_id) REFERENCES users (id)
) COMMENT='文章';

CREATE TABLE comments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  content VARCHAR(1000) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_post (post_id),
  CONSTRAINT fk_comment_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  CONSTRAINT fk_comment_user FOREIGN KEY (user_id) REFERENCES users (id)
) COMMENT='评论';

CREATE TABLE tags (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(40) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_tag_name (name)
) COMMENT='标签';

CREATE TABLE post_tags (
  post_id BIGINT UNSIGNED NOT NULL,
  tag_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (post_id, tag_id),
  CONSTRAINT fk_pt_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  CONSTRAINT fk_pt_tag FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
) COMMENT='文章-标签';`,
  },
  {
    id: 'shop',
    source: `CREATE TABLE customers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(60) NOT NULL,
  phone VARCHAR(20) DEFAULT NULL,
  PRIMARY KEY (id)
) COMMENT='客户';

CREATE TABLE products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sku VARCHAR(32) NOT NULL,
  name VARCHAR(100) NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  stock INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_sku (sku)
) COMMENT='商品';

CREATE TABLE orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  total DECIMAL(10,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_customer (customer_id),
  CONSTRAINT fk_order_customer FOREIGN KEY (customer_id) REFERENCES customers (id)
) COMMENT='订单';

CREATE TABLE order_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_order (order_id),
  CONSTRAINT fk_item_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_item_product FOREIGN KEY (product_id) REFERENCES products (id)
) COMMENT='订单明细';`,
  },
]

export const JAVA_EXAMPLES: readonly SourceExample[] = [
  {
    id: 'animal',
    source: `public abstract class Animal {
    protected String name;
    public abstract void speak();
}

public interface Flyable {
    void fly();
}

public class Bird extends Animal implements Flyable {
    private int wings;
    public void speak() {}
    public void fly() {}
}

public class Sparrow extends Bird {
    public void migrate(Sparrow companion) {}
}`,
  },
  {
    id: 'shapes',
    source: `public interface Shape {
    double area();
}

public abstract class AbstractShape implements Shape {
    protected String id;
    public abstract double area();
}

public class Circle extends AbstractShape {
    private double radius;
    public double area() { return 0; }
}

public class Rectangle extends AbstractShape {
    private double width;
    private double height;
    public double area() { return 0; }
}

public class Square extends Rectangle {
    public double area() { return 0; }
}`,
  },
]

export const FLOWCHART_EXAMPLES: readonly SourceExample[] = [
  {
    id: 'publish',
    source: `start 开始
input 撰写文章
process 提交审核
decision 审核通过？
process 修正后重新提交
output 发布上线
end 结束

开始 --> 撰写文章
撰写文章 --> 提交审核
提交审核 --> 审核通过？
审核通过？ --> 修正后重新提交 [否]
修正后重新提交 --> 提交审核
审核通过？ --> 发布上线 [是]
发布上线 --> 结束`,
  },
  {
    id: 'deploy',
    source: `start 开始
process 拉取代码
process 运行测试
decision 测试通过？
process 修复失败用例
process 构建产物
process 发布到服务器
output 通知完成
end 结束

开始 --> 拉取代码
拉取代码 --> 运行测试
运行测试 --> 测试通过？
测试通过？ --> 修复失败用例 [否]
修复失败用例 --> 运行测试
测试通过？ --> 构建产物 [是]
构建产物 --> 发布到服务器
发布到服务器 --> 通知完成
通知完成 --> 结束`,
  },
]
